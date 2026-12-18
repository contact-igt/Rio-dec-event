import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import express from "express";
import pg from "pg";
import sharp from "sharp";
import { openCompetitionEntry } from "../src/competition-entry.ts";
import { adminAuth, createAdminAccount } from "../src/admin-auth.ts";
import { adminReadApi } from "../src/admin-read.ts";
import { privateReturningCodes, recoveryAdmin } from "../src/returning-code-recovery.ts";
import { competitionDraftRoutes } from "../src/competition-drafts.ts";
import { competitionSponsorRoutes } from "../src/competition-sponsors.ts";
import { clientWorkflowRoutes, publicOwnedCompetition } from "../src/client-workflow.ts";
import { judgingApi, rubric } from "../src/judging.ts";
import { competitionHistoryRoutes } from "../src/competition-history.ts";
import { PrismaClient } from "../src/generated/prisma/client.ts";
import { participantResults } from "../src/participant-results.ts";
import { createPrivateRegistrationApp } from "../src/private-registration-server.ts";
import { createPrivateWebsiteAdapterApp } from "../src/private-website-adapter.ts";
import { privatePhotoRoutes } from "../src/private-photo-routes.ts";
import { detectPerson } from "../src/person-photo.ts";
import { createPrivatePhotoSubmissions, PrivatePhotoError } from "../src/private-photo-submissions.ts";
import { rioEventSchedule } from "../../admin/lib/rio-event-schedule.ts";

const pgBin = process.env.RIO_PRIVATE_TEST_PG_BIN;
test("competition ownership enforces same-competition references and protects historical staff reads", {
  skip: pgBin ? false : "Set RIO_PRIVATE_TEST_PG_BIN to the PostgreSQL 17 bin directory",
  timeout: 150_000,
}, async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "rio-competition-ownership-"));
  const data = join(directory, "data");
  const passwordFile = join(directory, "password");
  const password = randomBytes(32).toString("hex");
  const user = "rio_test_owner";
  const run = (command, args, stdio = "pipe") => execFileSync(join(pgBin, command + (process.platform === "win32" ? ".exe" : "")),
    args, { stdio, timeout: 25_000 });
  const socket = createServer().listen(0, "127.0.0.1");
  await once(socket, "listening");
  const { port } = socket.address();
  await new Promise((resolve) => socket.close(resolve));
  const target = { port, host: "127.0.0.1", database: "postgres", user, password };
  const owner = new pg.Client(target);
  let started = false;
  let reader, judge, officialJudge, officialPhoto, officialReader, photoDb, server, adapterServer, entryAdapterServer;
  t.after(async () => {
    try {
      await Promise.all([server, adapterServer, entryAdapterServer].filter(Boolean).map((running) => new Promise((resolve) => running.close(resolve))));
      await Promise.all([reader?.$disconnect(), judge?.$disconnect(), officialJudge?.$disconnect(), officialPhoto?.$disconnect(), officialReader?.$disconnect(), photoDb?.$disconnect(), owner.end()]);
    } finally {
      if (started) run("pg_ctl", ["-D", data, "-m", "fast", "-w", "stop"]);
      assert.equal(dirname(directory), tmpdir());
      await rm(directory, { force: true, recursive: true });
    }
  });
  await writeFile(passwordFile, password, { mode: 0o600 });
  run("initdb", ["-D", data, "-U", user, "-A", "scram-sha-256", "--pwfile", passwordFile, "--no-locale"]);
  try {
    run("pg_ctl", ["-D", data, "-l", join(directory, "server.log"), "-o", `-h 127.0.0.1 -p ${port}`, "-w", "start"], "ignore");
    started = true;
  } catch (error) {
    try {
      run("pg_ctl", ["-D", data, "status"]);
      started = true;
    } catch {
      started = false;
    }
    throw error;
  }
  await owner.connect();
  const migrations = new URL("../prisma/migrations/", import.meta.url);
  const legacy = { participant: randomUUID(), round: randomUUID(), submission: randomUUID() };
  for (const item of (await readdir(migrations, { withFileTypes: true })).filter((entry) => entry.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
    if (item.name === "20261211020000_competition_record_ownership") {
      await owner.query(`INSERT INTO participants(id,public_id,whatsapp,name,relation_name,age,locality,address,consent_at,updated_at)
        VALUES($1,'RIO888','+12025550188','Legacy Fixture','Fixture Contact',30,'Fixture','Fixture',now(),now())`, [legacy.participant]);
      await owner.query(`INSERT INTO rounds(id,number,opens_at,closes_at,updated_at) VALUES($1,88,'2030-01-01','2030-01-02',now())`, [legacy.round]);
      await owner.query(`INSERT INTO submissions(id,public_id,participant_id,round_id,slot,status,submitted_at,updated_at)
        VALUES($1,'Legacy fixture entry',$2,$3,1,'SUBMITTED','2030-01-01',now())`, [legacy.submission, legacy.participant, legacy.round]);
    }
    await owner.query(await readFile(new URL(item.name + "/migration.sql", migrations), "utf8"));
  }
  assert.deepEqual((await owner.query(`SELECT competition_id,participant_id,round_id,submitted_at::date::text AS date
    FROM submissions WHERE id=$1`, [legacy.submission])).rows,
    [{ competition_id: null, participant_id: legacy.participant, round_id: legacy.round, date: "2030-01-01" }]);
  await owner.query(`CREATE ROLE rio_admin_live_reader LOGIN PASSWORD '${password}';
    CREATE ROLE rio_judging_writer LOGIN PASSWORD '${password}';
    CREATE ROLE rio_demo_photo_writer LOGIN PASSWORD '${password}';
    GRANT SELECT (id,name,public_id,legacy_public_id,whatsapp,relation_name,age,email,locality,address,instagram_confirmed_at,photo_usage_recorded_at),
      INSERT (id,whatsapp,name,relation_name,age,email,locality,address,consent_at,created_at,updated_at,instagram_confirmed_at,photo_usage_consent,photo_usage_recorded_at)
      ON participants TO rio_demo_photo_writer;
    GRANT USAGE ON SEQUENCE participant_registration_id_seq TO rio_demo_photo_writer;
    GRANT SELECT ON rounds,submissions,submission_images TO rio_demo_photo_writer;
    GRANT SELECT ON scored_shortlist_versions TO rio_demo_photo_writer;
    GRANT INSERT ON submissions,submission_images TO rio_demo_photo_writer;
    GRANT UPDATE (status,submitted_at,reservation_expires_at,updated_at) ON submissions TO rio_demo_photo_writer;
    GRANT SELECT ON participants,submissions,rounds,submission_images TO rio_admin_live_reader;
    GRANT SELECT ON judging_assignments,judging_weeks,judges,judge_scores,weekly_score_revisions,published_score_amendments,
      scored_shortlist_versions,participants,submissions,rounds,competition_workflow,competition_workflow_rounds,shortlist_reviews,shortlist_publications TO rio_judging_writer;
    GRANT UPDATE (locked_at) ON judging_weeks TO rio_judging_writer;
    GRANT UPDATE (opens_at,closes_at) ON rounds TO rio_judging_writer;
    GRANT INSERT ON judging_weeks,judging_assignments,weekly_score_revisions,scored_shortlist_versions,competition_workflow_rounds TO rio_judging_writer;
    GRANT UPDATE ON competition_workflow_rounds TO rio_judging_writer;
    GRANT UPDATE (active) ON judges TO rio_judging_writer;
    GRANT SELECT ON competition_workflow_rounds,shortlist_reviews,shortlist_publications,scored_shortlist_versions TO rio_admin_live_reader;`);
  await owner.query(await readFile(new URL("../deploy/competition-history-grants.sql", import.meta.url), "utf8"));
  await owner.query((await readFile(new URL("../deploy/competition-entry-grants.sql", import.meta.url), "utf8"))
    .replace("current_database() <> 'rio_kolam_client_demo'", "current_database() <> 'postgres'"));
  await owner.query(await readFile(new URL("../deploy/competition-draft-grants.sql", import.meta.url), "utf8"));
  await owner.query((await readFile(new URL("../deploy/competition-operations-grants.sql", import.meta.url), "utf8"))
    .replace("current_database() <> 'rio_kolam_client_demo'", "current_database() <> 'postgres'"));
  await owner.query((await readFile(new URL("../deploy/competition-handover-grants.sql", import.meta.url), "utf8"))
    .replace("current_database() <> 'rio_kolam_client_demo'", "current_database() <> 'postgres'"));
  await owner.query(await readFile(new URL("../deploy/demo-corrections-grants.sql", import.meta.url), "utf8"));
  await owner.query("GRANT SELECT (requested_at) ON returning_code_requests TO rio_demo_photo_writer");
  await owner.query(`CREATE ROLE rio_official_admin_reader LOGIN PASSWORD '${password}'; CREATE ROLE rio_official_photo_writer LOGIN PASSWORD '${password}';
    CREATE ROLE rio_official_judging_writer LOGIN PASSWORD '${password}';`);
  await owner.query((await readFile(new URL("../deploy/official-competition-grants.sql", import.meta.url), "utf8"))
    .replaceAll("rio_kolam", "postgres"));
  await owner.query(await readFile(new URL("../deploy/judge-assignment-history-grants.sql", import.meta.url), "utf8"));
  const revisedGrants = await readFile(new URL("../deploy/revised-competition-grants.sql", import.meta.url), "utf8");
  await owner.query(revisedGrants);
  await owner.query(revisedGrants.replaceAll("rio_official_admin_reader", "rio_admin_live_reader")
    .replaceAll("rio_official_photo_writer", "rio_demo_photo_writer").replaceAll("rio_official_judging_writer", "rio_judging_writer"));
  const instagramGrants = (await readFile(new URL("../deploy/official-instagram-grants.sql", import.meta.url), "utf8")).replaceAll("rio_kolam", "postgres");
  await owner.query(instagramGrants);
  await owner.query(instagramGrants.replaceAll("rio_official_admin_reader", "rio_admin_live_reader")
    .replaceAll("rio_official_photo_writer", "rio_demo_photo_writer").replaceAll("rio_official_judging_writer", "rio_judging_writer"));
  const [access] = (await owner.query(`SELECT
    has_column_privilege('rio_official_admin_reader','competitions','deleted_at','SELECT') AS read,
    has_table_privilege('rio_official_admin_reader','participants','INSERT') AS can_write,
    has_function_privilege('rio_official_photo_writer','check_submission_photos(uuid)','EXECUTE') AS can_check`)).rows;
  assert.deepEqual(access, { read: true, can_write: false, can_check: true });
  reader = new PrismaClient({ adapter: new PrismaPg({ ...target, user: "rio_admin_live_reader" }) });
  judge = new PrismaClient({ adapter: new PrismaPg({ ...target, user: "rio_judging_writer" }) });
  officialJudge = new PrismaClient({ adapter: new PrismaPg({ ...target, user: "rio_official_judging_writer" }) });
  officialPhoto = new PrismaClient({ adapter: new PrismaPg({ ...target, user: "rio_official_photo_writer" }) });
  officialReader = new PrismaClient({ adapter: new PrismaPg({ ...target, user: "rio_official_admin_reader" }) });
  photoDb = new PrismaClient({ adapter: new PrismaPg({ ...target, user: "rio_demo_photo_writer" }) });
  const judgeId = randomUUID();
  const otherJudge = randomUUID();
  await owner.query(`INSERT INTO judges(id,name,email,salt,password_hash,active,updated_at) VALUES
    ($1,'Fixture A','fixture-a@example.invalid',$3,$4,true,now()),
    ($2,'Fixture B','fixture-b@example.invalid',$3,$4,true,now())`, [judgeId, otherJudge, "0".repeat(32), "0".repeat(128)]);
  const dates = ["2030-01-01", "2030-01-02", "2030-01-03", "2030-01-04", "2030-01-05"];
  const fixtures = [];
  for (const number of [1, 2, 3]) {
    const id = randomUUID(), round = randomUUID(), participant = randomUUID(), submission = randomUUID();
    const status = ["ARCHIVED", "COMPLETED", "DRAFT"][number - 1];
    await owner.query(`INSERT INTO competitions(id,name,status,starts_at,ends_at,final_opens_at,final_closes_at,results_at,winner_count)
      VALUES($1,'Fixture Competition',$2,$3,$4,$5,$6,$6,3)`, [id, status, dates[0], dates[4], dates[2], dates[3]]);
    await owner.query(`INSERT INTO competition_round_settings VALUES($1,$2,$3,$4,$5,5)`, [id, number, ...dates.slice(0, 3)]);
    await owner.query(`INSERT INTO rounds(id,competition_id,number,opens_at,closes_at,updated_at)
      VALUES($1,$2,$3,$4,$5,now())`, [round, id, number, ...dates.slice(0, 2)]);
    await owner.query(`INSERT INTO participants(id,competition_id,public_id,whatsapp,name,relation_name,age,locality,address,consent_at,updated_at)
      VALUES($1,$2,$3,$4,'Fixture Participant','Fixture Contact',30,'Fixture','Fixture',now(),now())`,
      [participant, id, "RIO00" + number, "+1202555010" + number]);
    const reference = "RIO-DEMO-" + submission;
    await owner.query(`INSERT INTO submissions(id,competition_id,public_id,participant_id,round_id,slot,status,submitted_at,updated_at)
      VALUES($1,$2,$3,$4,$5,1,'SUBMITTED',now(),now())`, [submission, id, reference, participant, round]);
    await owner.query(`INSERT INTO submission_images(id,submission_id,kind,object_key,content_type,size_bytes,updated_at)
      VALUES($1,$2,'MAIN',$3,'image/jpeg',32,now())`, [randomUUID(), submission, "fixture/" + submission]);
    fixtures.push({ id, round, participant, submission, reference });
  }
  const [first, second, draft] = fixtures;
  await owner.query("SELECT setval('public.participant_registration_id_seq',888)");
  await owner.query("INSERT INTO judging_weeks(round_id) VALUES($1)", [first.round]);
  await owner.query("INSERT INTO judging_assignments(round_id,judge_id) VALUES($1,$2)", [first.round, judgeId]);
  const insertSubmission = (scope, participant, round) => owner.query(`INSERT INTO submissions(id,competition_id,public_id,participant_id,round_id,slot,status,submitted_at,updated_at)
    VALUES(gen_random_uuid(),$1,gen_random_uuid()::text,$2,$3,2,'SUBMITTED',now(),now())`, [scope, participant, round]);
  await assert.rejects(insertSubmission(first.id, second.participant, first.round), { code: "23503" });
  await assert.rejects(insertSubmission(first.id, first.participant, second.round), { code: "23503" });
  await assert.rejects(insertSubmission(null, first.participant, first.round), { code: "23503" });
  await owner.query("INSERT INTO competition_final_publications(competition_id,version,published_by,competition_name) VALUES($1,1,'Fixture Admin','Fixture Competition')", [first.id]);
  const award = (position, item) => owner.query(`INSERT INTO competition_final_awards(competition_id,publication_version,position,participant_id,submission_id,prize_title)
    VALUES($1,1,$2,$3,$4,'Fixture Prize')`, [first.id, position, item.participant, item.submission]);
  await assert.rejects(award(1, second), { code: "23503" });
  const reserved = randomUUID();
  await owner.query(`INSERT INTO submissions(id,competition_id,public_id,participant_id,round_id,slot,status,reservation_expires_at,updated_at)
    VALUES($1,$2,'Reserved fixture entry',$3,$4,2,'RESERVED',now(),now())`, [reserved, first.id, first.participant, first.round]);
  await assert.rejects(award(1, { ...first, submission: reserved }), { code: "23503" });
  await owner.query("DELETE FROM submissions WHERE id=$1 AND status='RESERVED'", [reserved]);
  await award(1, first);
  await assert.rejects(award(2, first), { code: "23505" });
  const app = express();
  const token = randomBytes(32).toString("base64url");
  const expiresAt = Date.now() + 60_000;
  app.use(createPrivateRegistrationApp(photoDb.participant, { token, fixtures: new Set(), expiresAt, demoDeadline: expiresAt, clientWorkflow: true },
    Date.now, undefined, participantResults(photoDb, false, { certificates: "winners" }, true, true, true, true)));
  let clock = Date.parse("2030-01-01T12:00:00Z");
  const entryNow = () => clock;
  const objects = new Map();
  let failNextWrite = false;
  let measuring = false;
  const detectorTimes = [];
  const storage = {
    async put(key, photo) {
      if (failNextWrite) { failNextWrite = false; throw new Error("Synthetic storage failure"); }
      if (measuring) await writeFile(join(directory, key.replaceAll("/", "-")), photo.body);
      objects.set(key, photo.kind);
    }, async remove(key) {
      if (measuring) await rm(join(directory, key.replaceAll("/", "-")), { force: true });
      objects.delete(key);
    }
  };
  const open = async () => {
    const round = await openCompetitionEntry(photoDb, entryNow());
    if (!round) throw new PrivatePhotoError(409, "ROUND_CLOSED");
    const service = createPrivatePhotoSubmissions({
      prisma: round.revised ? officialPhoto : photoDb, storage, roundId: round.id, competitionId: round.competitionId, revised: round.revised, final: round.final, finalEntryPolicy: round.finalEntryPolicy,
      allowParticipant: () => true, now: entryNow, comparePhotos: measuring
    });
    return { ...round, service };
  };
  const entryExpiry = Date.parse("2032-01-01T00:00:00Z");
  const scopedUploads = privatePhotoRoutes(undefined, {
    token, expiresAt: entryExpiry, origin: "http://127.0.0.1:4401", now: entryNow, openRound: open,
    privateMemberLookup: true, personDetector: async (body) => {
      if (!measuring) return "present";
      const start = performance.now();
      try { return await detectPerson(body); }
      finally { detectorTimes.push(performance.now() - start); }
    }, profileDb: photoDb
  });
  const ownedApp = () => createPrivateRegistrationApp(photoDb.participant, {
    token, fixtures: new Set(), expiresAt: entryExpiry,
    demoDeadline: entryExpiry, clientWorkflow: true, flexibleSynthetic: true, competitionDb: photoDb
  }, entryNow, scopedUploads,
    participantResults(officialPhoto, false, { certificates: "winners" }, true, true, true, true), undefined, open);
  app.use("/owned", ownedApp());
  app.use("/calendar", ownedApp());
  if (process.env.RIO_PROFILE_LOCAL_UPLOADS === "true") app.use("/load", ownedApp());
  app.use((request, response, next) => {
    const fixture = request.get("X-Fixture-Staff");
    if (fixture === "admin") response.locals.staff = { role: "ADMIN", email: "fixture@example.invalid" };
    else if (fixture) response.locals.staff = { role: "JUDGE", id: fixture === "assigned" ? judgeId : otherJudge, version: 1 };
    next();
  });
  const previewBytes = await sharp({ create: { width: 32, height: 32, channels: 3, background: "#f28942" } }).webp().toBuffer();
  const fixtureSigner = Object.assign(async () => "https://example.invalid/fixture", { preview: async () => previewBytes });
  app.use("/competitions/:competitionId/history", competitionHistoryRoutes(reader, judge, fixtureSigner));
  const logos = new Map();
  const sponsorStorage = {
    async put(competitionId, body) { const key = competitionId + "/" + randomUUID(); logos.set(key, body); return key; },
    async get(key) { return logos.get(key); },
    async remove(key) { logos.delete(key); },
  };
  app.use("/management/competitions/:competitionId/sponsors", competitionSponsorRoutes(judge, sponsorStorage));
  app.use("/public-recovery", privateReturningCodes(photoDb, true));
  app.use("/staff-scope/:competitionId", (request, response, next) => {
    if (response.locals.staff?.role !== "ADMIN") return response.sendStatus(403);
    response.locals.competitionId = request.params.competitionId;
    next();
  }, recoveryAdmin(judge, reader, [], true), adminReadApi(reader, undefined, entryNow, false, true, true));
  app.use("/management", competitionDraftRoutes(judge, true, entryNow));
  app.use("/official/competitions/:competitionId/sponsors", competitionSponsorRoutes(officialJudge, sponsorStorage));
  app.use("/official", competitionDraftRoutes(officialJudge, true, entryNow, true));
  app.use("/manage-scope/:competitionId", (request, response, next) => {
    if (!response.locals.staff) return response.sendStatus(401);
    response.locals.competitionId = request.params.competitionId;
    next();
  }, clientWorkflowRoutes(judge, entryNow, entryExpiry, { publish: true, certificates: "winners" }, true, true));
  const adminOrigin = "https://fixture-admin.example.invalid";
  const adminPassword = randomBytes(32).toString("base64url");
  const adminAccount = await createAdminAccount("official-fixture@example.invalid", adminPassword);
  const authenticated = adminAuth(adminAccount, adminOrigin);
  app.use("/authenticated", authenticated, recoveryAdmin(officialJudge, officialReader, [adminAccount], true, true));
  app.use("/authenticated-history/:competitionId", authenticated, competitionHistoryRoutes(officialReader, officialJudge, undefined, false,
    clientWorkflowRoutes(officialJudge, entryNow, undefined, { publish: true, certificates: "winners" }, true, true, true), undefined, true));
  app.use("/api/private-results-official", participantResults(officialPhoto, true, { certificates: "winners" }, false, true, true, true, true));
  app.use("/api/returning-codes", (request, response, next) => {
    if (request.get("authorization") !== "Bearer " + token) return response.sendStatus(401);
    next();
  }, privateReturningCodes(officialPhoto, true, true));
  app.use("/authenticated/:competitionId", (request, response, next) => {
    response.locals.competitionId = request.params.competitionId;
    next();
  }, clientWorkflowRoutes(officialJudge, entryNow, undefined, { publish: true, certificates: "winners" }, true, true, true), judgingApi(officialJudge, adminAccount.email, undefined, true, true, true, true));
  app.get("/active", async (_request, response) => response.json(await publicOwnedCompetition(reader, clock, false, officialJudge)));
  app.use((error, _request, response, _next) => response.status(500).json({ message: error.message }));
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  async function get(competition, path, staff, status) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/competitions/${competition}/history${path}`,
      { headers: staff ? { "X-Fixture-Staff": staff } : {}, redirect: "manual" });
    assert.equal(response.status, status, response.status === status ? undefined : await response.text());
    return response;
  }
  await get(first.id, "/submissions", null, 401);
  await get(draft.id, "/submissions", "admin", 404);
  await get(first.id, "/submissions", "unassigned", 404);
  await get(second.id, "/submissions", "assigned", 404);
  const listing = await (await get(first.id, "/participants", "admin", 200)).json();
  assert.deepEqual(listing.rows.map(({ publicId }) => publicId), ["RIO001"]);
  const judged = await (await get(first.id, "/participants", "assigned", 200)).json();
  assert.equal(judged.rows[0].whatsapp, undefined);
  await get(first.id, "/submissions/" + second.reference, "admin", 404);
  await get(first.id, "/submissions/" + second.reference + "/images/MAIN", "assigned", 404);
  await get(first.id, "/submissions/" + first.reference + "/images/MAIN", "assigned", 302);
  const previewPath = "/submissions/" + first.reference + "/images/MAIN?variant=preview";
  await get(first.id, previewPath, null, 401);
  await get(first.id, previewPath, "unassigned", 404);
  const preview = await get(first.id, previewPath, "assigned", 200);
  assert.equal(preview.headers.get("content-type"), "image/webp");
  assert.equal(preview.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(Buffer.from(await preview.arrayBuffer()), previewBytes);
  const awards = await (await get(first.id, "/awards", "admin", 200)).json();
  assert.deepEqual(awards.rows.map(({ participantId, position }) => [participantId, position]), [["RIO001", 1]]);
  await get(first.id, "/awards", "assigned", 403);
  const ranking = await (await get(first.id, "/rankings/1", "admin", 200)).json();
  assert.deepEqual(ranking.rows, []);
  assert.equal((await (await get(first.id, "/rankings/1?view=shortlists", "admin", 200)).json()).published, null);
  await get(first.id, "/rankings/2", "admin", 404);
  await get(first.id, "/rankings/1", "assigned", 403);

  await owner.query("UPDATE competitions SET status='ACTIVE' WHERE id=$1", [second.id]);
  await assert.rejects(owner.query("UPDATE competitions SET status='ACTIVE' WHERE id=$1", [first.id]), { code: "23505" });
  const proxyToken = randomBytes(32).toString("hex");
  const returningKey = randomBytes(32).toString("base64url");
  const publicOrigin = "https://registration.example.invalid";
  const { app: adapter } = createPrivateWebsiteAdapterApp({
    adapterOrigin: publicOrigin, upstreamBaseUrl: `http://127.0.0.1:${server.address().port}`, upstreamOrigin: "http://127.0.0.1:4401",
    operatorToken: token, staticDir: ".", participantWorkflow: true, clientWorkflow: true,
    hosted: { gatewayOrigin: "https://gateway.example.invalid", token: proxyToken, returningKey, demoDeadline: expiresAt },
  });
  adapterServer = adapter.listen(0, "127.0.0.1");
  await once(adapterServer, "listening");
  const codeKey = createHmac("sha256", returningKey).update("RIO isolated client demo returning proof").digest();
  const codeFor = (id, phone) => id + "." + createHmac("sha256", codeKey).update(id + ":" + phone).digest("base64url");
  const certificate = (participant, phone, competitionId, code = codeFor(participant, phone)) =>
    fetch(`http://127.0.0.1:${adapterServer.address().port}/api/private-test/certificate`, {
      method: "POST", headers: { Origin: publicOrigin, Authorization: "Bearer " + proxyToken, "Content-Type": "application/json", "X-RIO-Client-Demo": "true" },
      body: JSON.stringify({ whatsapp: phone, returningCode: code, competitionId, week: "FINAL" }),
    });
  const firstPhone = "+12025550101";
  assert.equal((await certificate("RIO001", firstPhone, first.id, "invalid")).status, 401);
  assert.equal((await certificate("RIO001", firstPhone, second.id)).status, 404);
  assert.equal((await certificate("RIO002", "+12025550102", first.id)).status, 404);
  const upstream = await fetch(`http://127.0.0.1:${server.address().port}/api/private-results/certificate`, {
    method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({ whatsapp: firstPhone, publicId: "RIO001", competitionId: first.id, week: "FINAL" }),
  });
  assert.equal(upstream.status, 200, upstream.ok ? undefined : await upstream.text());
  assert.match(upstream.headers.get("content-disposition"), new RegExp(`^attachment; filename=("?)RIO-DEMO-${first.id}-FINAL-P1-RIO001\\.pdf\\1$`));
  await upstream.body.cancel();
  const valid = await certificate("RIO001", firstPhone, first.id);
  assert.equal(valid.status, 200);
  assert.equal(valid.headers.get("content-disposition"), `attachment; filename="RIO-DEMO-${first.id}-FINAL-P1-RIO001.pdf"`);
  assert.equal(Buffer.from(await valid.arrayBuffer()).subarray(0, 5).toString(), "%PDF-");
  const status = await fetch(`http://127.0.0.1:${adapterServer.address().port}/api/private-test/updates`, {
    method: "POST", headers: { Origin: publicOrigin, Authorization: "Bearer " + proxyToken, "Content-Type": "application/json", "X-RIO-Client-Demo": "true" },
    body: JSON.stringify({ whatsapp: firstPhone, returningCode: codeFor("RIO001", firstPhone) }),
  });
  assert.equal(status.status, 200, status.ok ? undefined : await status.text());
  const archived = await status.json();
  assert.equal(archived.competitionId, first.id);
  assert.equal(archived.final.certificate, true);
  assert.equal(archived.final.prizeTitle, "Fixture Prize");
  assert.deepEqual(archived.entries.map(({ submissionId }) => submissionId), ["RIO001-W1-01"]);

  const upstreamBase = `http://127.0.0.1:${server.address().port}/owned`;
  const expiredClock = Date.now() + 300_000;
  const { app: entryAdapter } = createPrivateWebsiteAdapterApp({
    adapterOrigin: publicOrigin, upstreamBaseUrl: upstreamBase, upstreamOrigin: "http://127.0.0.1:4401", operatorToken: token,
    staticDir: ".", participantWorkflow: true, clientWorkflow: true, largePhotos: true,
    hosted: { gatewayOrigin: "https://gateway.example.invalid", token: proxyToken, returningKey, demoDeadline: expiredClock },
  }, (url, options) => url.endsWith("/api/client-demo")
    ? Promise.resolve(Response.json({ expiresAt: expiredClock, clientWorkflow: true }))
    : fetch(clock < Date.parse("2028-01-01") ? url.replace("/owned/", "/calendar/")
      : measuring && url.endsWith("/api/registrations") ? url.replace("/owned/", "/load/") : url, options));
  entryAdapterServer = entryAdapter.listen(0, "127.0.0.1");
  await once(entryAdapterServer, "listening");
  const entryBase = `http://127.0.0.1:${entryAdapterServer.address().port}/api/private-test`;
  const headers = { Origin: publicOrigin, Authorization: "Bearer " + proxyToken, "X-RIO-Client-Demo": "true", "Content-Type": "application/json" };
  const post = (path, input) => fetch(entryBase + path, { method: "POST", headers, body: JSON.stringify(input) });
  const member = await (await post("/member-status", { whatsapp: firstPhone })).json();
  assert.deepEqual(member, { competitionId: second.id, roundId: second.round, week: 2, registered: false, remaining: 2 });
  const form = {
    fullName: "Synthetic Participant", relation: "Synthetic Contact", age: 30, whatsapp: firstPhone, locality: "Fixture", address: "Fixture address",
    accepted: true, eligible: true, instagramConfirmed: true, photoUsageConsent: false, competitionId: second.id, roundId: second.round
  };
  assert.equal((await post("/registrations", { ...form, competitionId: first.id, roundId: first.round })).status, 409);
  const registered = await post("/registrations", form);
  assert.equal(registered.status, 201, registered.ok ? undefined : await registered.text());
  const identity = await registered.json();
  assert.equal((await post("/registrations", form)).status, 409);
  assert.equal((await post("/member-status", { whatsapp: firstPhone, returningCode: codeFor("RIO001", firstPhone) })).status, 401);
  const capability = await (await fetch(entryBase + "/status", { headers: { Authorization: "Bearer " + proxyToken } })).json();
  const picture = (background) => sharp({ create: { width: 48, height: 48, channels: 3, background } }).png().toBuffer();
  const main = await picture("#a85900"), verification = await picture("#244287");
  const submit = (roundId, competitionId, registration = identity, phone = firstPhone, options = {}) => {
    const photos = new FormData();
    photos.append("publicId", registration.publicId);
    photos.append("kolam", new Blob([options.main ?? main], { type: options.mainType ?? "image/png" }), options.mainType === "image/jpeg" ? "kolam.jpg" : "kolam.png");
    photos.append("verification", new Blob([options.verification ?? verification], { type: "image/png" }), "verification.png");
    return fetch(entryBase + "/submissions", {
      method: "POST", body: photos, headers: {
        Origin: publicOrigin, "X-RIO-Demo-Ticket": capability.uploadTicket, "Idempotency-Key": options.key ?? randomUUID(),
        "X-RIO-Participant-Code": registration.returningCode, "X-RIO-Participant-Mobile": phone,
        "X-RIO-Competition": competitionId, "X-RIO-Round": roundId,
      }
    });
  };
  assert.equal((await submit(first.round, first.id)).status, 409);
  for (const remaining of [1, 0]) {
    const upload = await submit(second.round, second.id);
    assert.equal(upload.status, 201, upload.ok ? undefined : await upload.text());
    assert.equal((await upload.json()).remaining, remaining);
  }
  assert.equal((await submit(second.round, second.id)).status, 409);
  assert.equal(objects.size, 4);
  const persisted = await owner.query(`SELECT count(*)::int AS entries FROM submissions s JOIN participants p ON p.id=s.participant_id
    WHERE p.whatsapp=$1 AND s.competition_id=$2 AND s.round_id=$3 AND s.status='SUBMITTED'`, [firstPhone, second.id, second.round]);
  assert.equal(persisted.rows[0].entries, 2);
  const [matchTarget, matchPartner] = (await owner.query(`SELECT s.id FROM submissions s JOIN participants p ON p.id=s.participant_id
    WHERE p.whatsapp=$1 AND s.competition_id=$2 AND s.status='SUBMITTED' ORDER BY s.slot`, [firstPhone, second.id])).rows;
  await owner.query(`UPDATE submission_images SET sha256=$1 WHERE kind='MAIN' AND submission_id=ANY($2::uuid[])`,
    ["a".repeat(64), [first.submission, matchTarget.id, matchPartner.id]]);
  await owner.query("SELECT public.check_submission_photos($1)", [matchTarget.id]);
  const partners = await owner.query(`SELECT other.submission_id FROM submission_images img
    JOIN photo_matches m ON img.id IN (m.first_image_id,m.second_image_id)
    JOIN submission_images other ON other.id=CASE WHEN img.id=m.first_image_id THEN m.second_image_id ELSE m.first_image_id END
    WHERE img.submission_id=$1`, [matchTarget.id]);
  assert.deepEqual(partners.rows, [{ submission_id: matchPartner.id }]);
  await owner.query("UPDATE competitions SET status='COMPLETED' WHERE id=$1", [second.id]);
  assert.equal((await submit(second.round, second.id)).status, 409);
  await owner.query(`INSERT INTO competition_workflow(id,starts_at,ends_at,final_opens_at,final_closes_at,results_at,prizes,sponsors)
    VALUES(true,'2030-01-01','2031-07-01','2031-06-01','2031-06-02','2031-06-03','[]','[]')`);
  const legacySchedule = (await owner.query("SELECT * FROM competition_workflow")).rows[0];

  const managed = `http://127.0.0.1:${server.address().port}`;
  async function command(path, input, expected = 200, staff = "admin") {
    const response = await fetch(managed + path, {
      method: input === undefined ? "GET" : "POST",
      ...(input === undefined ? {} : { body: JSON.stringify(input) }), headers: { "X-Fixture-Staff": staff, "Content-Type": "application/json" }
    });
    assert.equal(response.status, expected, `${path}: ${response.status === expected ? "" : await response.text()}`);
    return response.json().catch(() => null);
  }
  const unsigned = await fetch(managed + "/authenticated/" + first.id + "/workflow/shortlist/1");
  assert.equal(unsigned.status, 401);
  const login = await fetch(managed + "/authenticated/auth/login", {
    method: "POST", headers: { Origin: adminOrigin, "Content-Type": "application/json" },
    body: JSON.stringify({ email: adminAccount.email, password: adminPassword }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get("set-cookie").split(";")[0];
  async function officialCommand(path, input, expected = 200) {
    const response = await fetch(managed + path, {
      method: input === undefined ? "GET" : "POST",
      ...(input === undefined ? {} : { body: JSON.stringify(input) }),
      headers: { Origin: adminOrigin, Cookie: cookie, "Content-Type": "application/json" }
    });
    assert.equal(response.status, expected, `${path}: ${response.status === expected ? "" : await response.text()}`);
    if (response.status !== 204) return response.json();
  }
  await owner.query("UPDATE participants SET whatsapp='+916000000020' WHERE id=$1", [first.participant]);
  await owner.query("UPDATE participants SET whatsapp='+916000000021' WHERE id=$1", [second.participant]);
  const recoveryAdapter = createPrivateWebsiteAdapterApp({
    adapterOrigin: publicOrigin, upstreamBaseUrl: `http://127.0.0.1:${server.address().port}`, upstreamOrigin: "http://127.0.0.1:4401",
    operatorToken: token, staticDir: ".", participantWorkflow: true, clientWorkflow: true, indianMobiles: true,
    hosted: { gatewayOrigin: "https://gateway.example.invalid", token: proxyToken, returningKey, demoDeadline: expiresAt, recovery: true },
  }, (url, options) => fetch(url.replace("/api/private-results/", "/api/private-results-official/"), options)).app.listen(0, "127.0.0.1");
  await once(recoveryAdapter, "listening");
  t.after(() => new Promise(resolve => recoveryAdapter.close(resolve)));
  const recoveryEndpoint = `http://127.0.0.1:${recoveryAdapter.address().port}/api/private-test`;
  const recoveryCall = (operation, input) => fetch(recoveryEndpoint + "/" + operation, {
    method: "POST", headers: { Origin: publicOrigin, Authorization: "Bearer " + proxyToken, "Content-Type": "application/json", "X-RIO-Client-Demo": "true" },
    body: JSON.stringify(input),
  });
  const legacyCode = codeFor("RIO001", "+916000000020");
  // Use the deployed public adapter and official least-privilege roles without hosted mutations.
  assert.equal((await recoveryCall("updates", { whatsapp: "6000000020", returningCode: legacyCode })).status, 200);
  for (const whatsapp of ["invalid", "+916000000097", "60000 00020", "+91 (60000) 00020"]) {
    assert.equal((await recoveryCall("recovery", { whatsapp })).status, 202);
  }
  let queue = await officialCommand("/authenticated/recovery");
  assert.equal(queue.pending, 1);
  assert.equal(queue.rows[0].publicId, "RIO001");
  assert.equal(queue.rows[0].competitionName, "Fixture Competition");
  const replacement = await officialCommand("/authenticated/recovery/" + queue.rows[0].id, {
    password: adminPassword, verification: "Verified the fixture registration",
  });
  assert.equal((await recoveryCall("updates", { whatsapp: "6000000020", returningCode: legacyCode })).status, 401);
  const renewed = await recoveryCall("updates", { whatsapp: "6000000020", returningCode: replacement.code });
  assert.equal(renewed.status, 200);
  assert.equal((await renewed.json()).final.certificate, true);
  const pdf = await recoveryCall("certificate", { whatsapp: "6000000020", returningCode: replacement.code, competitionId: first.id, week: "FINAL" });
  assert.equal(pdf.status, 200);
  await pdf.arrayBuffer();

  await owner.query("UPDATE participants SET whatsapp='+916000000021' WHERE id=$1", [draft.participant]);
  await owner.query("UPDATE competitions SET status='ARCHIVED' WHERE id=$1", [draft.id]);
  await owner.query("UPDATE competitions SET status='ACTIVE' WHERE id=$1", [second.id]);
  assert.equal((await recoveryCall("recovery", { whatsapp: "6000000021" })).status, 202);
  queue = await officialCommand("/authenticated/recovery");
  const request = queue.rows.find(({ resolvedAt }) => !resolvedAt);
  assert.equal(request.publicId, "RIO002");
  assert.equal(request.matches, undefined);
  await owner.query("UPDATE competitions SET status='COMPLETED' WHERE id=$1", [second.id]);
  queue = await officialCommand("/authenticated/recovery");
  const unresolved = queue.rows.find(({ resolvedAt }) => !resolvedAt);
  assert.equal(unresolved.id, request.id);
  assert.deepEqual(unresolved.matches.map(({ publicId }) => publicId).sort(), ["RIO002", "RIO003"]);
  assert.equal((await officialCommand("/authenticated/recovery/" + unresolved.id, {
    password: adminPassword, verification: "Verified the fixture registration",
  }, 409)).code, "IDENTITY_SELECTION_REQUIRED");
  const resolved = await officialCommand("/authenticated/recovery/" + unresolved.id, {
    password: adminPassword, verification: "Verified the fixture registration", targetPublicId: "RIO002",
  });
  assert.match(resolved.code, /^RIO002\./);
  await owner.query("UPDATE participants SET whatsapp='+12025550101' WHERE id=$1", [first.participant]);
  await owner.query("UPDATE participants SET whatsapp='+12025550102' WHERE id=$1", [second.participant]);
  await owner.query("UPDATE participants SET whatsapp='+12025550103' WHERE id=$1", [draft.participant]);
  await owner.query("UPDATE competitions SET status='DRAFT' WHERE id=$1", [draft.id]);

  await owner.query("UPDATE returning_code_requests SET requested_at=now()-interval '16 minutes' WHERE resolved_at IS NOT NULL");

  for (const count of [2, 3, 4]) {
    const origin = Date.UTC(2031, count, 1);
    const hour = (hour) => new Date(origin + hour * 3600000).toISOString();
    const setup = {
      name: `Synthetic ${count}-week competition`, startsAt: hour(0), endsAt: hour(count * 3 + 8),
      finalOpensAt: hour(count * 3 + 1), finalClosesAt: hour(count * 3 + 2), resultsAt: hour(count * 3 + 3),
      winnerCount: count - 1, giftHamper: "Fixture hamper", prizes: [{ position: 1, title: "Fixture award", visible: true }],
      weeks: Array.from({ length: count }, (_, i) => ({ week: i + 1, opensAt: hour(i * 3), closesAt: hour(i * 3 + 1), publishAfter: hour(i * 3 + 2), limit: i + 1 }))
    };
    clock = origin;
    const official = await command("/official/competitions", setup, 201);
    const officialRoot = "/official/competitions/" + official.id;
    const changed = {
      ...setup, giftHamper: "Updated fixture hamper", winnerCount: count,
      prizes: [{ position: count, title: "Updated fixture award", details: "Fixture value", visible: true }], revision: official.revision
    };
    const invalid = await command(officialRoot, { ...changed, weeks: changed.weeks.map((week) => ({ ...week, limit: 0 })) }, 422);
    assert.ok(invalid.fields["limit-1"]);
    await command(officialRoot, changed);
    const saved = await command(officialRoot);
    assert.equal(saved.giftHamper, changed.giftHamper);
    assert.equal(saved.winnerCount, count);
    assert.equal(saved.weeks.length, count);
    assert.deepEqual(saved.prizes, changed.prizes);
    assert.deepEqual(saved.weeks.map(({ limit }) => limit), setup.weeks.map(({ limit }) => limit));
    assert.deepEqual((await command(officialRoot + "/sponsors")).rows, []);
    await command(officialRoot + "/lifecycle", { action: "activate", judgeId, revision: saved.revision }, 403, "assigned");
    assert.equal((await command(officialRoot + "/lifecycle", { action: "activate", judgeId, revision: saved.revision })).status, "ACTIVE");
    assert.equal((await owner.query("SELECT count(*)::int AS count FROM rounds WHERE competition_id=$1", [official.id])).rows[0].count, count);
    await command(officialRoot + "/lifecycle", { action: "pause", revision: saved.revision + 1 });
    await command(officialRoot + "/lifecycle", { action: "delete", revision: saved.revision + 2, confirmName: setup.name });
    assert.equal((await owner.query("SELECT count(*)::int AS count FROM rounds WHERE competition_id IS NULL")).rows[0].count, 1);
    const created = await command("/management/competitions", setup, 201);
    const root = "/management/competitions/" + created.id;
    const workflow = "/manage-scope/" + created.id + "/workflow";
    const officialWorkflow = "/authenticated/" + created.id + "/workflow";
    const archivedBefore = await command("/active");
    assert.equal(archivedBefore.active, false);
    await command(root + "/sponsors", { action: "save", name: "Fixture sponsor", website: "javascript:alert(1)", position: 1, visible: false }, 422);
    await command(root + "/sponsors", { action: "save", name: "Fixture sponsor", position: 2, visible: true, logo: main.toString("base64") }, 201);
    clock = origin + (count * 3 + 8) * 3600000;
    assert.equal((await command("/management/competitions")).rows.find(({ id }) => id === created.id).canActivate, false);
    assert.equal((await command(root + "/lifecycle", { action: "activate", judgeId, revision: 1 }, 409)).code, "DRAFT_SCHEDULE_EXPIRED");
    clock = origin;
    const activated = await command(root + "/lifecycle", { action: "activate", judgeId, revision: 1 });
    assert.equal(activated.status, "ACTIVE");
    const initial = await command("/active");
    const assignments = await officialCommand(officialWorkflow.replace("/workflow", "") + "/judging/weeks/1");
    assert.deepEqual(assignments.judgeIds, [judgeId]);
    assert.equal(assignments.rows, undefined);
    assert.equal(initial.weeks.length, count);
    assert.equal(initial.sponsors.length, 1);
    const sponsor = (await command(root + "/sponsors")).rows[0];
    const firstLogo = (await owner.query("SELECT logo_object_key,logo FROM competition_sponsors WHERE id=$1", [sponsor.id])).rows[0];
    assert.equal(firstLogo.logo, null);
    assert.ok(logos.has(firstLogo.logo_object_key));
    await command(root + "/sponsors", { action: "save", id: sponsor.id, name: "Renamed fixture sponsor", position: 3, visible: true });
    assert.ok(logos.has(firstLogo.logo_object_key));
    const jpeg = await sharp(main).jpeg().toBuffer();
    await command(root + "/sponsors", { action: "save", id: sponsor.id, name: "Renamed fixture sponsor", position: 3, visible: true, logo: jpeg.toString("base64") });
    assert.equal(logos.has(firstLogo.logo_object_key), false);
    assert.equal(initial.registrationOpen, true);
    await command(root, { ...setup, name: setup.name + " updated", revision: 2 }, 200);
    assert.equal((await command("/active")).name, setup.name + " updated");
    const rivals = await command("/management/competitions", setup, 201);
    await command("/management/competitions/" + rivals.id + "/lifecycle", { action: "activate", judgeId, revision: 1 }, 409);
    await command(root + "/lifecycle", { action: "delete", revision: 3, confirmName: setup.name + " updated" }, 409);
    await command(root + "/lifecycle", { action: "pause", revision: 3 });
    assert.equal((await command("/active")).registrationOpen, false);
    assert.equal(await openCompetitionEntry(photoDb, clock), undefined);
    await command(root + "/lifecycle", { action: "resume", revision: 4 });
    assert.equal((await command("/active")).activeRound, 1);
    const draftRoot = "/management/competitions/" + rivals.id;
    await command(draftRoot + "/lifecycle", { action: "delete", revision: 1, confirmName: "Wrong name" }, 409);
    await command(draftRoot + "/lifecycle", { action: "delete", revision: 1, confirmName: setup.name });
    await command(draftRoot, undefined, 404);
    const entries = [];
    for (let i = 0; i < count; i++) {
      clock = origin + (i * 3 + 0.25) * 3600000;
      const round = await openCompetitionEntry(photoDb, clock);
      assert.equal(round.competitionId, created.id);
      const registration = i === 0 ? await (await post("/registrations", { ...form, competitionId: created.id, roundId: round.id })).json() : entries[0].registration;
      assert.ok(registration.publicId);
      const upload = await submit(round.id, round.competitionId, registration);
      assert.equal(upload.status, 201, upload.ok ? undefined : await upload.text());
      const { submissionId } = await upload.json();
      entries.push({ submissionId, registration });
      if (i === 0) {
        const before = clock;
        clock = origin + (count * 3 + 8) * 3600000;
        const issue = await command(root + "/lifecycle", { action: "complete", revision: 5 }, 409);
        assert.deepEqual(issue, { code: "WEEKLY_PUBLICATIONS_PENDING", weeks: [1] });
        assert.equal((await command(root + "/lifecycle", { action: "pause", revision: 5 }, 409)).code, "COMPETITION_ENDED");
        clock = before;
      }
      const marks = Object.fromEntries(rubric.map(({ key }) => [key, 80 + i]));
      await command(workflow + "/entry/" + submissionId, { action: "score", marks, scale: "weighted-tenths-v1", comments: "", finalize: true, version: 0 }, 403);
      await command(workflow + "/entry/" + submissionId, { action: "score", marks, scale: "weighted-tenths-v1", comments: "", finalize: true, version: 0 }, 200, "assigned");
      const selected = [submissionId];
      if (i > 0) {
        const phone = "+120255501" + (30 + i);
        const entrant = await (await post("/registrations", { ...form, whatsapp: phone, competitionId: created.id, roundId: round.id })).json();
        assert.ok(entrant.publicId);
        const reply = await submit(round.id, round.competitionId, entrant, phone);
        assert.equal(reply.status, 201, reply.ok ? undefined : await reply.text());
        const extra = (await reply.json()).submissionId;
        await command(workflow + "/entry/" + extra, {
          action: "score", marks: Object.fromEntries(rubric.map(({ key }) => [key, 70 + i])),
          scale: "weighted-tenths-v1", comments: "", finalize: true, version: 0
        }, 200, "assigned");
        selected.push(extra);
      }
      clock = origin + (i * 3 + 2) * 3600000;
      const shortlist = officialWorkflow + "/shortlist/" + (i + 1);
      assert.equal((await officialCommand(shortlist)).limit, i + 1);
      if (i === 0) {
        assert.equal((await officialCommand(shortlist + "/publish", { version: 0 }, 409)).code, "SHORTLIST_SELECTION_REQUIRED");
        assert.equal((await officialCommand(shortlist + "/select", { entryIds: [submissionId, submissionId], version: 0 }, 422)).code, "INVALID_SHORTLIST");
      }
      await officialCommand(shortlist + "/select", { entryIds: selected, version: 0 });
      assert.deepEqual((await officialCommand(shortlist)).selected, selected);
      if (i === 1) {
        await owner.query("UPDATE competition_workflow_rounds SET shortlist_limit=1 WHERE round_id=$1", [round.id]);
        assert.equal((await officialCommand(shortlist + "/publish", { version: 1 }, 409)).code, "SHORTLIST_LIMIT_CHANGED");
        await owner.query("UPDATE competition_workflow_rounds SET shortlist_limit=2 WHERE round_id=$1", [round.id]);
      }
      await Promise.all([1, 1].map(version => officialCommand(shortlist + "/publish", { version })));
      const published = await officialCommand(shortlist);
      assert.equal(published.version, 3);
      assert.equal(published.state, "PUBLISHED");
      assert.deepEqual(published.published, selected);
      const snapshot = (await command("/active")).weeks.find(({ week }) => week === i + 1);
      assert.deepEqual(snapshot.entries.map(({ submissionId }) => submissionId), selected);
      const update = await fetch(managed + "/api/private-results/updates", {
        method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: JSON.stringify({
          whatsapp: firstPhone, publicId: registration.publicId,
        })
      });
      assert.equal(update.status, 200);
      assert.equal((await update.json()).entries.find((entry) => entry.submissionId === submissionId).status, "SHORTLISTED");
    }
    const historyRounds = await (await get(created.id, "/rounds", "admin", 200)).json();
    assert.deepEqual(historyRounds.rows.map(({ number }) => number), Array.from({ length: count }, (_, i) => i + 1));
    for (const round of historyRounds.rows) {
      const week = round.number;
      const historicalPeople = await (await get(created.id, `/participants?round=${week}`, "admin", 200)).json();
      const historicalEntries = await (await get(created.id, `/submissions?round=${week}&limit=1`, "admin", 200)).json();
      const rankings = await (await get(created.id, `/rankings/${week}?limit=1`, "admin", 200)).json();
      const shortlist = await (await get(created.id, `/rankings/${week}?view=shortlists`, "admin", 200)).json();
      assert.equal(historicalPeople.total, week === 1 ? 1 : 2);
      assert.equal(historicalEntries.total, historicalPeople.total);
      assert.equal(historicalEntries.rows[0].round.number, week);
      assert.equal(typeof historicalEntries.rows[0].score, "number");
      assert.equal(rankings.rows[0].rank, 1);
      assert.equal(rankings.rows[0].score, (79 + week) / 10);
      assert.equal(shortlist.rows[0].submissionId, entries[week - 1].submissionId);
      assert.ok(shortlist.published.recordedAt);
      await get(created.id, `/submissions/${shortlist.rows[0].submissionId}/images/MAIN`, "admin", 302);
    }
    const historyPost = await fetch(managed + "/competitions/" + created.id + "/history/workflow/final",
      { method: "POST", headers: { "X-Fixture-Staff": "admin" } });
    assert.equal(historyPost.status, 405);
    const staff = "/staff-scope/" + created.id;
    const weekOne = await command(staff + "/participants?round=1");
    assert.equal(weekOne.total, 1);
    assert.equal(weekOne.rows[0]._count.submissions, 1);
    const weekTwo = await command(staff + "/participants?round=2");
    assert.equal(weekTwo.total, 2);
    assert.equal((await command(staff + "/participants?q=" + entries[0].registration.publicId + "&round=2")).total, 1);
    const recoveryUrl = managed + "/public-recovery/request";
    const recover = (whatsapp, publicId) => fetch(recoveryUrl, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ whatsapp, publicId })
    });
    // Exercise the shared number in successive competitions without relying on limiter resets.
    if (count === 3) {
      const phone = "+916000000001";
      await owner.query("UPDATE participants SET whatsapp=$1 WHERE public_id=$2 OR id=$3",
        [phone, entries[0].registration.publicId, first.participant]);
      const [known, duplicate, unknown] = await Promise.all([
        recover(phone), recover(phone), recover("+916000000099"),
      ]);
      assert.equal(known.status, 202);
      assert.equal(await known.text(), await unknown.text());
      assert.equal(duplicate.status, 202);
      const recovery = await command(staff + "/recovery");
      assert.equal(recovery.pending, 1);
      assert.equal(recovery.rows[0].publicId, entries[0].registration.publicId);
      assert.equal(recovery.rows[0].whatsapp, phone);
      assert.equal((await recover(phone, "RIO001")).status, 202);
      assert.equal((await command("/staff-scope/" + first.id + "/recovery")).pending, 1);
      await command(staff + "/recovery", undefined, 403, "assigned");
    }
    clock = origin + (count * 3 + 1) * 3600000;
    const ranking = await command(workflow);
    assert.equal(ranking.winnerCount, count - 1);
    assert.deepEqual(ranking.ranking[0].entryIds, [entries.at(-1).submissionId]);
    const awards = ranking.ranking.slice(0, count - 1).map(({ entryIds }) => entryIds[0]);
    await officialCommand(officialWorkflow + "/final", { action: "save", version: 0, entryIds: awards, resolution: "" });
    await officialCommand(officialWorkflow + "/final", { action: "approve", version: 1 });
    await officialCommand(officialWorkflow + "/final", { action: "publish", version: 2 }, 409);
    clock = origin + (count * 3 + 3) * 3600000;
    await officialCommand(officialWorkflow + "/final", { action: "publish", version: 2, consentedNames: ["RIO9999"] }, 422);
    await officialCommand(officialWorkflow + "/final", {
      action: "publish", version: 2,
      consentedNames: [ranking.ranking[0].participantId]
    });
    const published = await command("/active");
    assert.equal(published.winners.length, count - 1);
    const scopedHistory = "/authenticated-history/" + created.id;
    const contactPath = scopedHistory + "/awards?contact=1";
    assert.equal((await fetch(managed + contactPath)).status, 401);
    await get(created.id, "/awards?contact=1", "assigned", 403);
    const management = await officialCommand(contactPath);
    assert.equal(management.rows.length, count - 1);
    for (const winner of management.rows) {
      assert.equal(winner.submissionId, awards[winner.position - 1]);
      const matching = ranking.ranking[winner.position - 1];
      assert.equal(winner.score, matching.average);
      assert.equal(winner.participantId, matching.participantId);
      const details = await officialCommand(scopedHistory + "/participants/" + winner.participantId);
      assert.equal(winner.whatsapp, details.whatsapp);
      assert.equal(winner.locality, details.locality);
      assert.equal(winner.name, details.name);
      assert.equal("address" in winner, false);
      assert.equal("email" in winner, false);
      assert.ok(details.submissions.some((entry) => (entry.submissionId ?? entry.publicId) === winner.submissionId));
      const certPath = managed + scopedHistory + "/workflow/final/certificate/" + winner.position;
      assert.equal((await fetch(certPath + "?publication=9999", { headers: { Cookie: cookie } })).status, 409);
      const pdf = await fetch(certPath + "?publication=" + winner.version, { headers: { Cookie: cookie } });
      assert.equal(pdf.status, 200);
      assert.match(pdf.headers.get("content-type"), /^application\/pdf/);
      assert.match(pdf.headers.get("content-disposition"), new RegExp("FINAL-P" + winner.position + "-" + winner.participantId + "\\.pdf"));
      await pdf.arrayBuffer();
      await officialCommand("/authenticated-history/" + first.id + "/participants/" + winner.participantId, undefined, 404);
    }
    const recordedWinners = await (await get(created.id, "/awards", "admin", 200)).json();
    assert.ok(recordedWinners.rows.every((winner) => !("whatsapp" in winner) && !("locality" in winner)));
    assert.equal(recordedWinners.rows.length, count - 1);
    assert.equal(recordedWinners.rows[0].position, 1);
    assert.equal(recordedWinners.rows[0].week, count);
    assert.equal(recordedWinners.rows[0].score, (79 + count) / 10);
    assert.equal(published.winners[0].prizeTitle, "Fixture award");
    assert.equal(published.winners[0].name, "Synthetic Participant");
    assert.ok(published.winners.slice(1).every(({ name }) => name === undefined));
    assert.ok(published.winners.every((winner) => !("whatsapp" in winner) && !("locality" in winner) &&
      !("address" in winner) && !("email" in winner)));
    assert.equal(published.weeks.filter((week) => week.publishedAt).length, count);
    if (count === 4) {
      const correctionPath = workflow + "/entry/" + entries[0].submissionId;
      const marks = Object.fromEntries(rubric.map(({ key }) => [key, 95]));
      await command(correctionPath, { action: "score", marks, scale: "weighted-tenths-v1", comments: "", finalize: true, version: 1, reason: "Fixture scoring correction" }, 200, "assigned");
      await command(correctionPath + "/approve-correction", { judgeId, version: 1 });
      assert.deepEqual((await command("/active")).winners, published.winners);
      await command(workflow + "/final", { action: "save", version: 3, entryIds: awards, resolution: "" }, 409);
      const shortlist = workflow + "/shortlist/1";
      assert.equal((await command(shortlist + "/publish", { version: 1 }, 409)).code, "SHORTLIST_SCORES_CHANGED");
      assert.deepEqual((await command(shortlist)).published, [entries[0].submissionId]);
      await command(shortlist + "/select", { entryIds: [entries[0].submissionId], version: 4 });
      await command(shortlist + "/publish", { version: 5 });
      const revised = await command(workflow);
      assert.deepEqual(revised.ranking[0].entryIds, [entries[0].submissionId]);
      const revisedAwards = revised.ranking.slice(0, 3).map(({ entryIds }) => entryIds[0]);
      await command(workflow + "/final", { action: "save", version: 4, entryIds: revisedAwards, resolution: "" });
      await command(workflow + "/final", { action: "approve", version: 5 });
      await command(workflow + "/final", { action: "publish", version: 6 });
    }
    clock = origin + (count * 3 + 8) * 3600000;
    await command(root + "/lifecycle", { action: "complete", revision: 5 });
    await command(root + "/lifecycle", { action: "archive", revision: 6 });
    assert.equal((await command("/active")).active, false);
    const history = await (await get(created.id, "/awards", "admin", 200)).json();
    assert.equal(history.rows[0].participantId, entries[0].registration.publicId);
    const archivedContacts = await officialCommand(contactPath);
    assert.equal(archivedContacts.rows[0].participantId, history.rows[0].participantId);
    assert.equal(archivedContacts.rows[0].whatsapp, management.rows.find((winner) => winner.participantId === archivedContacts.rows[0].participantId).whatsapp);
    assert.deepEqual((await owner.query("SELECT * FROM competition_workflow")).rows[0], legacySchedule);
    if (count === 4) {
      clock = origin;
      const extra = await command("/management/competitions", setup, 201);
      const extraRoot = "/management/competitions/" + extra.id;
      await command(extraRoot + "/lifecycle", { action: "activate", judgeId, revision: 1 });
      await command(extraRoot + "/lifecycle", { action: "pause", revision: 2 });
      await command(extraRoot + "/lifecycle", { action: "delete", revision: 3, confirmName: setup.name });
      assert.equal(await openCompetitionEntry(photoDb, clock), undefined);
      const next = await command("/management/competitions", setup, 201);
      const nextRoot = "/management/competitions/" + next.id;
      await command(nextRoot + "/lifecycle", { action: "activate", judgeId, revision: 1 });
      const pinned = await publicOwnedCompetition(reader, clock, true, officialJudge, created.id);
      assert.equal(pinned.id, created.id);
      assert.equal(pinned.officialSeason, true);
      assert.equal(pinned.active, false);
      assert.equal(pinned.registrationOpen, false);
      assert.equal(pinned.winners[0].participantId, history.rows[0].participantId);
      assert.deepEqual(await publicOwnedCompetition(reader, clock, true, officialJudge, null),
        { reusable: true, demo: false, active: false });
      clock = origin + (count * 3 + 8) * 3600000;
      await command(nextRoot + "/lifecycle", { action: "complete", revision: 2 });
      const empty = await publicOwnedCompetition(reader, clock, true);
      assert.deepEqual(empty, { reusable: true, demo: false, active: false });
    }
  }
  await t.test("revised policy isolates IST limits and the published final shortlist", async (revisedTest) => {
    const date = (time) => new Date(time).toISOString();
    const setTime = (time) => { clock = Date.parse(time); };
    setTime("2026-12-15T12:00:00+05:30");
    assert.equal(rioEventSchedule.finalEntryPolicy, "ONCE");
    const pending = await command("/official/competitions", { ...rioEventSchedule, revised: true, finalEntryPolicy: "PENDING" }, 201);
    const pendingPath = "/official/competitions/" + pending.id;
    const pendingDraft = await command(pendingPath);
    assert.equal(pendingDraft.finalEntryPolicy, "PENDING");
    assert.deepEqual(pendingDraft.weeks.map(({ opensAt, closesAt }) => [opensAt, closesAt]), [
      ["2026-12-18T18:30:00.000Z", "2026-12-26T18:30:00.000Z"],
      ["2026-12-26T18:30:00.000Z", "2027-01-02T18:30:00.000Z"],
      ["2027-01-02T18:30:00.000Z", "2027-01-09T18:30:00.000Z"],
    ]);
    assert.equal(pendingDraft.finalOpensAt, "2027-01-10T18:30:00.000Z");
    assert.equal(pendingDraft.finalClosesAt, "2027-01-15T18:30:00.000Z");
    assert.equal((await command(pendingPath + "/lifecycle", { action: "activate", judgeId, revision: 1 }, 409)).code, "FINAL_ENTRY_POLICY_REQUIRED");
    assert.equal((await command(pendingPath, { ...rioEventSchedule, revised: true, finalEntryPolicy: "DAILY", revision: 1 })).revision, 2);
    const setup = {
      name: "Revised fixture", revised: true, winnerCount: 3, finalEntryPolicy: "ONCE", finalShortlistLimit: 10,
      startsAt: date("2031-07-01T00:00:00+05:30"), endsAt: date("2031-07-16T23:59:59+05:30"),
      finalOpensAt: date("2031-07-14T00:00:00+05:30"), finalClosesAt: date("2031-07-16T00:00:00+05:30"),
      finalReviewOpensAt: date("2031-07-15T00:00:00+05:30"), finalShortlistSelectAt: date("2031-07-16T07:00:00+05:30"),
      finalShortlistAt: date("2031-07-16T08:00:00+05:30"),
      resultsAt: date("2031-07-17T09:00:00+05:30"),
      weeks: [
        { week: 1, opensAt: date("2031-07-01T00:00:00+05:30"), closesAt: date("2031-07-11T00:00:00+05:30"), publishAfter: date("2031-07-11T00:00:00+05:30"), limit: 10 },
        { week: 2, opensAt: date("2031-07-11T00:00:00+05:30"), closesAt: date("2031-07-12T00:00:00+05:30"), publishAfter: date("2031-07-12T00:00:00+05:30"), limit: 10 },
        { week: 3, opensAt: date("2031-07-12T00:00:00+05:30"), closesAt: date("2031-07-13T00:00:00+05:30"), publishAfter: date("2031-07-13T00:00:00+05:30"), limit: 10 },
      ]
    };
    setTime("2031-07-01T23:59:00+05:30");
    const competition = await command("/official/competitions", setup, 201);
    // This fixture models completed competitions that predate Instagram verification.
    await command("/official/competitions/" + competition.id + "/lifecycle", { action: "activate", judgeId, revision: 1 });
    const workflow = "/manage-scope/" + competition.id + "/workflow";
    const firstRound = await openCompetitionEntry(photoDb, clock);
    assert.equal(firstRound.revised, true);
    const members = [];
    for (const suffix of Array.from({ length: 12 }, (_, index) => 40 + index)) {
      const phone = "+120255501" + suffix;
      const response = await post("/registrations", { ...form, whatsapp: phone, competitionId: competition.id, roundId: firstRound.id });
      assert.equal(response.status, 201, await response.clone().text());
      members.push({ phone, registration: await response.json() });
    }
    const send = (round, member, options) => submit(round.id, competition.id, member.registration, member.phone, options);
    const auth = { whatsapp: members[0].phone, registrationId: members[0].registration.publicId, returningCode: members[0].registration.returningCode };
    assert.equal((await post("/member-status", { ...auth, registrationId: members[1].registration.publicId })).status, 401);
    assert.equal((await (await post("/member-status", auth)).json()).remaining, 1);
    const width = 1850;
    const jpeg = await sharp(randomBytes(width * width * 3), { raw: { width, height: width, channels: 3 } })
      .jpeg({ quality: 100, chromaSubsampling: "4:4:4" }).toBuffer();
    const png = await sharp(randomBytes(1800 * 1900 * 3), { raw: { width: 1800, height: 1900, channels: 3 } })
      .png({ compressionLevel: 0 }).toBuffer();
    assert.ok([jpeg, png].every(photo => photo.length > 9 * 1024 * 1024 && photo.length <= 10 * 1024 * 1024));
    assert.equal((await send(firstRound, members[1], { main: Buffer.alloc(10 * 1024 * 1024 + 1) })).status, 413);
    const key = randomUUID();
    const payload = { key, main: jpeg, mainType: "image/jpeg", verification: png };
    const entry = await send(firstRound, members[0], payload);
    assert.equal(entry.status, 201, await entry.clone().text());
    assert.equal((await send(firstRound, members[0], payload)).status, 200);
    assert.equal((await (await send(firstRound, members[0])).json()).code, "DAILY_LIMIT_REACHED");
    const firstEntry = (await entry.json()).submissionId;
    const lifecyclePath = "/official/competitions/" + competition.id + "/lifecycle";
    const deactivate = { action: "deactivate", revision: 2, confirmName: setup.name };
    await command(lifecyclePath, deactivate, 403, "assigned");
    assert.equal((await command(lifecyclePath, { ...deactivate, confirmName: "Wrong name" }, 409)).code, "COMPETITION_NAME_MISMATCH");
    const reservation = randomUUID();
    await owner.query(`INSERT INTO submissions(id,competition_id,public_id,participant_id,round_id,slot,status,entry_key,reservation_expires_at,updated_at)
      SELECT $1,$2,$3,id,$4,1,'RESERVED','2031-07-01',now()+interval '1 minute',now()
      FROM participants WHERE competition_id=$2 AND public_id=$5`, [reservation, competition.id, "RIO-DEMO-" + reservation, firstRound.id, members[1].registration.publicId]);
    try {
      assert.equal((await command(lifecyclePath, deactivate, 409)).code, "COMPETITION_UPLOADS_PENDING");
      assert.equal((await command("/active")).active, true);
    } finally {
      await owner.query("DELETE FROM submissions WHERE id=$1 AND status='RESERVED'", [reservation]);
    }
    assert.equal((await command(lifecyclePath, deactivate)).status, "DEACTIVATED");
    assert.equal((await command("/official/competitions")).rows.find(({ id }) => id === competition.id)?.canReactivate, true);
    assert.equal((await command("/active")).active, false);
    assert.equal(await openCompetitionEntry(photoDb, clock), undefined);
    assert.equal((await post("/member-status", auth)).status, 409);
    assert.equal((await send(firstRound, members[1])).status, 409);
    assert.equal((await command(lifecyclePath, { action: "reactivate", revision: 3 })).status, "ACTIVE");
    assert.equal((await openCompetitionEntry(photoDb, clock)).id, firstRound.id);
    assert.equal((await send(firstRound, members[0], payload)).status, 200);
    t.diagnostic(`Direct adapter fixture accepted JPEG ${jpeg.length} bytes and PNG ${png.length} bytes in one entry.`);
    setTime("2031-07-02T00:00:01+05:30");
    assert.equal((await (await post("/member-status", auth)).json()).remaining, 1);
    failNextWrite = true;
    assert.equal((await send(firstRound, members[0])).status, 503);
    assert.equal((await (await post("/member-status", auth)).json()).remaining, 1);
    const concurrent = await Promise.all([send(firstRound, members[0]), send(firstRound, members[0])]);
    assert.equal(concurrent.filter(r => r.status === 201).length, 1, await Promise.all(concurrent.map(r => r.clone().text())));
    const nextEntry = (await concurrent.find(r => r.status === 201).json()).submissionId;
    setTime("2031-07-05T12:00:00+05:30");
    assert.equal((await (await post("/member-status", auth)).json()).remaining, 1);
    assert.equal((await send(firstRound, members[1], { verification: main })).status, 422);
    const general = [firstEntry, nextEntry];
    for (const member of members.slice(1, 11)) {
      const result = await send(firstRound, member);
      assert.equal(result.status, 201, await result.clone().text());
      general.push((await result.json()).submissionId);
    }
    const score = (entry, marks, version = 0, reason) => command(workflow + "/entry/" + entry, {
      action: "score", scale: "equal-tenths-v2", marks, comments: "Fixture review", finalize: true, version, reason,
    }, 200, "assigned");
    const marks = { creativity: 90, precision: 80, appeal: 70, skill: 80 };
    assert.equal((await score(general[0], marks)).total, 8);
    for (const [i, id] of general.entries()) if (i) await score(id, { ...marks, skill: 80 - i });
    setTime("2031-07-11T00:00:01+05:30");
    async function shortlist(round, verifyDraft = false) {
      const path = workflow + "/shortlist/" + round;
      const { recommended, version, entries } = await command(path);
      assert.equal(recommended.length, 10);
      const selected = entries.filter(entry => recommended.includes(entry.submissionId));
      assert.equal(new Set(selected.map(({ participantId }) => participantId)).size, 10);
      const scored = entries.filter(({ score }) => score !== null);
      assert.ok(scored.every(({ score }, i) => i === 0 || score <= scored[i - 1].score));
      await command(path + "/select", { entryIds: recommended, version });
      assert.deepEqual((await command(path)).selected, recommended);
      if (verifyDraft) assert.equal((await command(workflow)).eligibleFinalCount, 0);
      await command(path + "/publish", { version: version + 1 });
      assert.deepEqual((await command(path)).published, recommended);
    }
    await shortlist(1, true);
    for (const [week, opens, closes] of [[2, 11, 12], [3, 12, 13]]) {
      setTime(`2031-07-${opens}T00:00:01+05:30`);
      const round = await openCompetitionEntry(photoDb, clock);
      assert.equal(round.number, week);
      for (const [i, member] of members.slice(0, 11).entries()) {
        const entry = await send(round, member);
        assert.equal(entry.status, 201, await entry.clone().text());
        await score((await entry.json()).submissionId, { ...marks, skill: 80 - i });
      }
      setTime(`2031-07-${closes}T00:00:01+05:30`);
      await shortlist(week);
    }
    assert.equal((await command(workflow)).eligibleFinalCount, 10);
    assert.equal(await openCompetitionEntry(photoDb, clock), undefined);
    setTime("2031-07-14T00:00:01+05:30");
    const finalRound = await openCompetitionEntry(photoDb, clock);
    assert.equal(finalRound.final, true);
    assert.equal((await post("/registrations", { ...form, whatsapp: "+12025550153", competitionId: competition.id, roundId: finalRound.id })).status, 409);
    assert.equal((await (await send(finalRound, members[11])).json()).code, "FINAL_NOT_ELIGIBLE");
    assert.equal((await send(firstRound, members[0])).status, 409);
    const finals = [];
    failNextWrite = true;
    assert.equal((await send(finalRound, members[0])).status, 503);
    const finalAttempts = await Promise.all([send(finalRound, members[0]), send(finalRound, members[0])]);
    assert.equal(finalAttempts.filter(({ status }) => status === 201).length, 1);
    finals.push((await finalAttempts.find(({ status }) => status === 201).json()).submissionId);
    assert.equal((await (await send(finalRound, members[0])).json()).code, "FINAL_LIMIT_REACHED");
    for (const member of members.slice(1, 10)) {
      const result = await send(finalRound, member);
      assert.equal(result.status, 201, await result.clone().text());
      finals.push((await result.json()).submissionId);
    }
    const early = { action: "score", scale: "equal-tenths-v2", marks, comments: "", finalize: true, version: 0 };
    await command(workflow + "/entry/" + finals[0], early, 409, "assigned");
    setTime("2031-07-15T00:00:01+05:30");
    assert.equal((await (await send(finalRound, members[0])).json()).code, "FINAL_LIMIT_REACHED");
    await command(workflow + "/entry/" + finals[0], early, 403);
    await command(workflow + "/entry/" + finals[0], { ...early, marks: { ...marks, symmetry: 80 } }, 422, "assigned");
    for (const [i, id] of finals.entries()) await score(id, { ...marks, skill: 70 + i });
    const finalRanking = (await command(workflow)).ranking;
    assert.equal(finalRanking.length, 10);
    assert.equal(finalRanking[0].entryIds[0], finals[9]);
    const finalPath = workflow + "/shortlist/final";
    const { recommended, version } = await command(finalPath);
    assert.equal(recommended.length, 10);
    const winners = recommended.slice(0, 3);
    await command(finalPath + "/select", { entryIds: recommended, version }, 409);
    setTime("2031-07-16T07:01:00+05:30");
    await command(finalPath + "/select", { entryIds: recommended, version });
    await command(finalPath + "/publish", { version: version + 1 }, 409);
    await command(workflow + "/final", { action: "save", version: 0, entryIds: winners, resolution: "" }, 409);
    setTime("2031-07-16T08:01:00+05:30");
    await command(finalPath + "/publish", { version: version + 1 });
    await command(workflow + "/final", { action: "save", version: 0, entryIds: winners, resolution: "" });
    await command(workflow + "/final", { action: "approve", version: 1 });
    await command(workflow + "/final", { action: "publish", version: 2 }, 409);
    setTime("2031-07-17T09:01:00+05:30");
    await command(workflow + "/final", { action: "publish", version: 2 });
    const published = await command("/active");
    assert.equal(published.winners.length, 3);
    assert.equal(published.finalShortlist.entries.length, 10);
    await revisedTest.test("participant updates and certificates use published revised snapshots", async () => {
      const proof = ({ phone, registration }) => ({ whatsapp: phone, returningCode: registration.returningCode });
      assert.equal((await post("/updates", { ...proof(members[9]), returningCode: "invalid" })).status, 401);
      const results = await post("/updates", proof(members[9]));
      assert.equal(results.status, 200, await results.clone().text());
      const data = await results.json();
      assert.equal(data.competitionId, competition.id);
      assert.deepEqual(data.entries.filter((entry) => !entry.final).map(({ week, status }) => [week, status]),
        [[1, "SHORTLISTED"], [2, "SHORTLISTED"], [3, "SHORTLISTED"]]);
      assert.equal(data.entries.find((entry) => entry.final)?.status, "SHORTLISTED");
      assert.deepEqual(data.finalRound, { eligible: true, submissionOpen: false, canSubmit: false, published: true, shortlisted: true });
      assert.deepEqual(data.final, { published: true, place: 1, prizeTitle: null, certificate: true });
      assert.ok(!("whatsapp" in data) && !("returningCode" in data));
      const file = (member) => post("/certificate", { ...proof(member), competitionId: data.competitionId, week: "FINAL" });
      const pdf = await file(members[9]);
      assert.equal(pdf.status, 200);
      assert.match(pdf.headers.get("content-disposition"), new RegExp(`RIO-DEMO-${competition.id}-FINAL-P1-${members[9].registration.publicId}\\.pdf`));
      assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), "%PDF-");
      assert.equal((await file(members[0])).status, 404);
      process.env.RIO_EVENT_CERTIFICATE_HOLD_COMPETITION_ID = competition.id;
      try {
        assert.equal((await file(members[9])).status, 404);
        const onHold = await (await post("/updates", proof(members[9]))).json();
        assert.equal(onHold.final.published, true);
        assert.equal(onHold.final.certificate, false);
        await command(workflow + "/final/certificate/1", undefined, 404);
      } finally {
        delete process.env.RIO_EVENT_CERTIFICATE_HOLD_COMPETITION_ID;
      }
      const outsider = await post("/updates", proof(members[11]));
      assert.equal(outsider.status, 200);
      const outsiderData = await outsider.json();
      assert.equal(outsiderData.finalRound.eligible, false);
      assert.equal(outsiderData.finalRound.shortlisted, false);
      assert.equal(outsiderData.final.certificate, false);
    });
    assert.equal((await certificate(members[9].registration.publicId, members[9].phone, competition.id)).status, 200);
    assert.equal((await certificate(members[0].registration.publicId, members[0].phone, competition.id)).status, 404);
    await score(finals[0], { ...marks, skill: 75 }, 1, "Synthetic correction after publication");
    await command(workflow + "/entry/" + finals[0] + "/approve-correction", { judgeId, version: 1 });
    const afterCorrection = await command("/active");
    assert.deepEqual(afterCorrection.winners, published.winners);
    assert.deepEqual(afterCorrection.finalShortlist, published.finalShortlist);
    assert.equal((await owner.query("SELECT count(*)::int AS n FROM public.participants WHERE competition_id=$1", [competition.id])).rows[0].n, 12);
    if (process.env.RIO_PROFILE_LOCAL_UPLOADS === "true") await revisedTest.test("measure staged local registration and upload concurrency", async () => {
      const photo = (name, width) => readFile(new URL("../../frontend/public/images/" + name, import.meta.url))
        .then((bytes) => sharp(bytes).resize(width).png().toBuffer());
      const sizes = await Promise.all([640, 1200, 1700].map(async (width) => ({
        main: await photo("kolam-demonstration.webp", width), verification: await photo("kolam-with-participant-demonstration.webp", width),
      })));
      assert.ok(sizes.every(({ main, verification }) => main.length <= 5 * 1024 * 1024 && verification.length <= 5 * 1024 * 1024));
      setTime("2031-07-07T12:00:00+05:30");
      measuring = true;
      let suffix = 53;
      for (const count of [1, 5, 10, 25]) {
        const start = performance.now();
        const cpu = process.cpuUsage();
        const objectsBefore = objects.size;
        const profiles = Array.from({ length: count }, () => "+120255501" + suffix++);
        const firstCheck = detectorTimes.length;
        const batch = Promise.all(profiles.map(async (phone, i) => {
          const start = performance.now();
          const response = await post("/registrations", { ...form, whatsapp: phone, competitionId: competition.id, roundId: firstRound.id });
          const registration = response.status;
          if (registration !== 201) return { registration, status: registration, code: (await response.json()).code, total: performance.now() - start, upload: 0 };
          const member = { phone, registration: await response.json() };
          const uploadStart = performance.now();
          const upload = await send(firstRound, member, sizes[i % sizes.length]);
          const payload = await upload.json();
          return { registration, status: upload.status, code: payload.code, total: performance.now() - start, upload: performance.now() - uploadStart };
        }));
        const galleryStart = performance.now();
        const [galleryMs, judgePreviewMs, connections, results] = await Promise.all([
          get(first.id, "/submissions?limit=12", "admin", 200).then(async (res) => { await res.arrayBuffer(); return Math.round(performance.now() - galleryStart); }),
          get(first.id, previewPath, "assigned", 200).then(async (res) => { await res.arrayBuffer(); return Math.round(performance.now() - galleryStart); }),
          owner.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database()").then(({ rows }) => rows[0].n),
          batch,
        ]);
        const wall = performance.now() - start;
        const elapsedCpu = process.cpuUsage(cpu);
        const ok = results.filter(({ status }) => status === 201).length;
        const percentile = (key, p) => Math.round(results.map((item) => item[key]).sort((a, b) => a - b)[Math.ceil(p * count) - 1]);
        t.diagnostic(JSON.stringify({
          concurrency: count, successful: ok, rate: ok * 1000 / wall, p50: percentile("total", .5),
          p95: percentile("total", .95), p99: percentile("total", .99), uploadP95: percentile("upload", .95),
          failureCodes: results.filter(({ status }) => status !== 201).map(({ status, code }) => ({ status, code })),
          maxRssKiB: process.resourceUsage().maxRSS, cpuMs: (elapsedCpu.user + elapsedCpu.system) / 1000, galleryMs, judgePreviewMs, connections,
          detectorMs: detectorTimes.slice(firstCheck).map(Math.round),
          photoBytes: sizes.map(({ main, verification }) => [main.length, verification.length])
        }));
        assert.equal(objects.size - objectsBefore, ok * 2);
        const stored = await owner.query(`SELECT count(DISTINCT p.id)::int AS people, count(DISTINCT s.id)::int AS submissions,
          count(img.id)::int AS images FROM participants p LEFT JOIN submissions s ON s.participant_id=p.id
          LEFT JOIN submission_images img ON img.submission_id=s.id WHERE p.competition_id=$1 AND p.whatsapp=ANY($2)`, [competition.id, profiles]);
        assert.deepEqual(stored.rows[0], { people: results.filter(({ registration }) => registration === 201).length, submissions: ok, images: ok * 2 });
        if (ok !== count || percentile("total", .95) > 5000) break;
      }
      measuring = false;
    });
    setTime("2031-07-17T09:01:00+05:30");
    assert.equal((await command(lifecyclePath, { ...deactivate, revision: 4 })).status, "DEACTIVATED");
    assert.equal((await command(lifecyclePath, { action: "reactivate", revision: 5 }, 409)).code, "COMPETITION_ENDED");
    assert.equal((await command("/active")).active, false);
    assert.equal((await certificate(members[9].registration.publicId, members[9].phone, competition.id)).status, 200);
    await get(competition.id, "/awards", "admin", 200);
    assert.equal((await command(lifecyclePath, { action: "complete", revision: 5 })).status, "COMPLETED");
    assert.equal((await command(lifecyclePath, { action: "archive", revision: 6 })).status, "ARCHIVED");
  });
  await t.test("2,000 participants support ranked pagination and manual Top 10 without profile verification", async () => {
    clock = Date.parse("2026-12-19T09:00:00+05:30");
    const name = "Large ranked shortlist fixture";
    const event = await command("/official/competitions", { ...rioEventSchedule, revised: true, name }, 201);
    const lifecycle = "/official/competitions/" + event.id + "/lifecycle";
    await command(lifecycle, { action: "activate", judgeId, revision: 1 });
    const round = await openCompetitionEntry(photoDb, clock);
    await owner.query(`INSERT INTO participants(id,competition_id,public_id,whatsapp,name,relation_name,age,locality,address,
      consent_at,updated_at,instagram_confirmed_at)
      SELECT gen_random_uuid(),$1,'RIO'||(50000+n),'+1202555'||(1000+n),'Synthetic '||n,'Fixture',30,'Fixture','Fixture',
        now(),now(),now() FROM generate_series(1,2000) n`, [event.id]);
    await owner.query(`INSERT INTO submissions(id,competition_id,public_id,participant_id,round_id,slot,status,entry_key,submitted_at,updated_at)
      SELECT ref,$1,'RIO-DEMO-'||ref,p.id,$2,1,'SUBMITTED','2026-12-19',now(),now()
      FROM participants p CROSS JOIN LATERAL (SELECT gen_random_uuid() AS ref WHERE p.id IS NOT NULL) ids
      WHERE p.competition_id=$1`, [event.id, round.id]);
    await owner.query(`INSERT INTO weekly_score_revisions(submission_id,judge_id,version,marks,total,comments,finalized)
      SELECT s.id,$2,1,jsonb_build_object('scale','equal-tenths-v2','criteria',
        jsonb_build_object('creativity',mark,'precision',mark,'appeal',mark,'skill',mark)),mark,'Synthetic',true
      FROM submissions s JOIN participants p ON p.id=s.participant_id
      CROSS JOIN LATERAL (SELECT 100-least(90,substring(p.public_id from 4)::int-50000) AS mark) value
      WHERE s.round_id=$1`, [round.id, judgeId]);
    clock = Date.parse(rioEventSchedule.weeks[0].publishAfter) + 1000;
    const workflow = "/manage-scope/" + event.id + "/workflow";
    const path = workflow + "/shortlist/1";
    const legacy = await owner.query(`UPDATE participants SET instagram_profile_url='https://www.instagram.com/fixture/',
      instagram_username='fixture', instagram_status='NOT_FOLLOWING'
      WHERE competition_id=$1 AND public_id='RIO50001' RETURNING id`, [event.id]);
    const first = await command(path);
    const last = await command(path + "?page=50");
    assert.equal(first.eligible, 2000);
    assert.equal(first.pages, 50);
    assert.deepEqual([first.entries.length, last.entries.length, last.entries[0].rank], [40, 40, 1961]);
    assert.deepEqual(first.profiles, []);
    assert.equal(first.recommended.length, 10);
    const legacyEntry = first.entries[0].submissionId;
    assert.ok(first.recommended.includes(legacyEntry));
    await command(path + "/select", { version: first.version, entryIds: first.recommended, automatic: true });
    const automatic = await command(path + "?filter=DRAFT");
    assert.equal(automatic.entries.length, 10);
    const manual = [...first.recommended.slice(0, 9), first.entries[10].submissionId];
    await command(path + "/select", { version: automatic.version, entryIds: manual, automatic: false });
    const draft = await command(path + "?filter=DRAFT");
    assert.deepEqual(draft.selected, manual);
    await command(path + "/publish", { version: draft.version }, 200);
    const after = await command(path);
    assert.deepEqual(after.entries.map(({ rank, score }) => [rank, score]), first.entries.map(({ rank, score }) => [rank, score]));
    assert.deepEqual(after.published, manual);
    assert.equal((await owner.query("SELECT instagram_username,instagram_status FROM participants WHERE id=$1", [legacy.rows[0].id])).rows[0].instagram_status, "NOT_FOLLOWING");
    await command(lifecycle, { action: "deactivate", revision: 2, confirmName: name });
  });
  await t.test("official draft edits preserve round ownership and lock published settings", async () => {
    const at = (value) => { clock = Date.parse(value); };
    at("2026-12-15T22:00:00+05:30");
    const setup = { ...rioEventSchedule, name: "Isolated official edit audit", revised: true };
    const { id } = await command("/official/competitions", setup, 201);
    const path = "/official/competitions/" + id;
    const lifecycle = path + "/lifecycle";
    const draft = await command(path, { ...setup, revision: 1, finalEntryPolicy: "DAILY" });
    const ready = await command(path, { ...setup, revision: draft.revision });
    const active = await command(lifecycle, { action: "activate", revision: ready.revision, judgeId });
    assert.equal(await openCompetitionEntry(photoDb, clock), undefined);
    const roster = "/authenticated/" + id + "/judging/weeks/";
    const password = randomBytes(24).toString("base64url");
    const extra = await officialCommand("/authenticated/" + id + "/judges", {
      name: "Extra isolated judge", email: "extra-judge@example.invalid",
      password, confirmPassword: password, active: true
    }, 201);
    await officialCommand(roster + "3", { judgeIds: [extra.id] }, 204);
    assert.deepEqual((await officialCommand(roster + "3")).judgeIds, [extra.id]);
    await officialCommand(roster + "3", { judgeIds: [judgeId] }, 204);
    assert.equal((await officialCommand(roster + "1", { judgeIds: [judgeId, otherJudge] }, 422)).code, "INVALID_ROSTER");
    await officialCommand(roster + "2", { judgeIds: [otherJudge] }, 204);
    await officialCommand("/authenticated/" + id + "/judges/" + otherJudge, { action: "status", active: false });
    try {
      await officialCommand(roster + "2", { reassign: { from: otherJudge, to: judgeId, reason: "Isolated judge roster verification" } }, 204);
      const { assignmentHistory } = await officialCommand(roster + "2");
      assert.equal(assignmentHistory[0].reason, "Isolated judge roster verification");
    } finally {
      await officialCommand("/authenticated/" + id + "/judges/" + otherJudge, { action: "status", active: true });
    }
    const assignedRounds = async () => (await owner.query(`SELECT r.id,r.number,a.judge_id FROM rounds r
      JOIN judging_assignments a ON a.round_id=r.id WHERE r.competition_id=$1 ORDER BY r.number`, [id])).rows;
    const initialRounds = await assignedRounds();
    assert.deepEqual(initialRounds.map(({ number, judge_id }) => [number, judge_id]), [[1, judgeId], [2, judgeId], [3, judgeId], [4, judgeId]]);
    await command(path, { ...setup, revision: active.revision, finalEntryPolicy: "DAILY" }, 409);
    const expanded = {
      ...setup, finalShortlistLimit: 20, winnerCount: 4,
      prizes: [...setup.prizes, { position: 4, title: "Isolated fourth prize", visible: true }],
      weeks: setup.weeks.map((week) => week.week === 1 ? { ...week, limit: 15 } : week)
    };
    const expandedSave = await command(path, { ...expanded, revision: active.revision });
    assert.equal((await command(path)).finalShortlistLimit, 20);
    assert.equal((await command(path)).winnerCount, 4);
    at("2026-12-18T23:59:59+05:30");
    assert.equal(await openCompetitionEntry(photoDb, clock), undefined);
    clock += 1000;
    const round = await openCompetitionEntry(photoDb, clock);
    assert.equal(round.number, 1);
    const phone = "+12025550173";
    const response = await post("/registrations", { ...form, whatsapp: phone, competitionId: id, roundId: round.id });
    assert.equal(response.status, 201, await response.clone().text());
    const registration = await response.json();
    const submitted = await submit(round.id, id, registration, phone);
    assert.equal(submitted.status, 201, await submitted.clone().text());
    const { submissionId } = await submitted.json();
    const workflow = "/manage-scope/" + id + "/workflow";
    await command(workflow + "/entry/" + submissionId, {
      action: "score", scale: "equal-tenths-v2",
      marks: { creativity: 92, precision: 82, appeal: 72, skill: 82 }, comments: "", finalize: true, version: 0
    }, 200, "assigned");
    assert.equal((await officialCommand(roster + "1", { judgeIds: [otherJudge] }, 409)).code, "ROSTER_LOCKED");
    const restored = await command(path, { ...setup, revision: expandedSave.revision });
    assert.deepEqual(await assignedRounds(), initialRounds);
    const { rows } = await owner.query(`SELECT (SELECT count(*)::int FROM participants WHERE competition_id=$1) AS people,
      (SELECT count(*)::int FROM submissions WHERE competition_id=$1 AND status='SUBMITTED') AS entries,
      (SELECT count(*)::int FROM weekly_score_revisions w JOIN submissions s ON s.id=w.submission_id WHERE s.competition_id=$1) AS scores`, [id]);
    assert.deepEqual(rows, [{ people: 1, entries: 1, scores: 1 }]);
    const shortlist = workflow + "/shortlist/1";
    at("2026-12-27T00:00:00+05:30");
    assert.equal((await openCompetitionEntry(photoDb, clock)).number, 2);
    const summary = await command(shortlist);
    await command(shortlist + "/select", { version: summary.version, entryIds: [submissionId], automatic: true });
    await command(shortlist + "/publish", { version: summary.version + 1, confirmShortfall: true });
    assert.equal((await officialCommand(roster + "1", { reassign: { from: judgeId, to: otherJudge, reason: "Isolated published round safeguard" } }, 409)).code, "RESULT_PUBLISHED");
    await command(path, { ...expanded, revision: restored.revision }, 422);
    assert.deepEqual((await command(shortlist)).published, [submissionId]);
    assert.equal((await command(path)).weeks[0].limit, 10);
    for (const [time, number] of [["2027-01-03T00:00:00+05:30", 3], ["2027-01-10T00:00:00+05:30", null],
    ["2027-01-11T00:00:00+05:30", 4], ["2027-01-16T00:00:00+05:30", null], ["2027-01-17T00:00:00+05:30", null]]) {
      at(time);
      assert.equal((await openCompetitionEntry(photoDb, clock))?.number ?? null, number);
    }
    await command(lifecycle, { action: "deactivate", revision: restored.revision, confirmName: setup.name });
  });
  await t.test("22 IST dates and publication without personal Instagram information", {
    skip: process.env.RIO_SKIP_DAILY_REGRESSION === "true",
  }, async (daily) => {
    clock = Date.parse("2026-12-18T23:59:59+05:30");
    const competition = await command("/official/competitions", {
      ...rioEventSchedule, revised: true, name: "25-day isolated fixture",
      winnerCount: 1, prizes: rioEventSchedule.prizes.slice(0, 1)
    }, 201);
    const lifecycle = "/official/competitions/" + competition.id + "/lifecycle";
    await command(lifecycle, { action: "activate", judgeId, revision: 1 });
    const workflow = "/manage-scope/" + competition.id + "/workflow";
    assert.equal(await openCompetitionEntry(photoDb, clock), undefined);
    clock += 1000;
    const first = await openCompetitionEntry(photoDb, clock);
    const phone = "+12025550169";
    const profile = { ...form, whatsapp: phone, competitionId: competition.id, roundId: first.id };
    const rejected = await post("/registrations", { ...profile, instagramConfirmed: false });
    assert.equal(rejected.status, 422);
    assert.ok((await rejected.json()).fields.instagramConfirmed);
    const response = await post("/registrations", profile);
    assert.equal(response.status, 201, await response.clone().text());
    const registration = await response.json();
    const auth = { whatsapp: phone, returningCode: registration.returningCode, registrationId: registration.publicId };
    const { rows: [record] } = await owner.query(`SELECT instagram_confirmed_at, instagram_profile_url
      FROM participants WHERE competition_id=$1 AND public_id=$2`, [competition.id, registration.publicId]);
    assert.ok(record.instagram_confirmed_at);
    assert.equal(record.instagram_profile_url, null);
    const ids = new Set();
    const marks = { creativity: 92, precision: 82, appeal: 72, skill: 82 };
    for (const [index, window] of rioEventSchedule.weeks.entries()) {
      const opens = Date.parse(window.opensAt), closes = Date.parse(window.closesAt);
      for (let time = opens; time < closes; time += 86400000) {
        clock = time + 1000;
        const round = await openCompetitionEntry(photoDb, clock);
        assert.equal(round.number, index + 1);
        const before = await post("/member-status", auth);
        assert.equal(before.status, 200);
        const context = await before.json();
        assert.equal(context.publicId, registration.publicId);
        assert.equal(context.remaining, 1);
        if (time === opens) {
          const failed = await submit(round.id, competition.id, registration, phone, { main: Buffer.from("invalid") });
          assert.equal(failed.status, 415);
          assert.equal((await (await post("/member-status", auth)).json()).remaining, 1);
        }
        const send = () => submit(round.id, competition.id, registration, phone);
        const attempts = time === opens ? await Promise.all([send(), send()]) : [await send()];
        const successful = attempts.find(attempt => attempt.status === 201);
        assert.ok(successful, await attempts[0].clone().text());
        assert.equal(attempts.filter(attempt => attempt.status === 201).length, 1);
        assert.ok(attempts.filter(attempt => attempt !== successful).every(attempt => [409, 429].includes(attempt.status)));
        const { submissionId, remaining } = await successful.json();
        assert.ok(!ids.has(submissionId));
        ids.add(submissionId);
        assert.equal(remaining, 0);
        assert.equal((await (await send()).json()).code, "DAILY_LIMIT_REACHED");
        await command(workflow + "/entry/" + submissionId, {
          action: "score", scale: "equal-tenths-v2", marks: { ...marks, skill: 80 + ids.size % 10 },
          comments: "Calendar fixture", finalize: true, version: 0
        }, 200, "assigned");
        daily.diagnostic(`${new Date(time + 330 * 60000).toISOString().slice(0, 10)} PASS round ${index + 1} ${submissionId}`);
      }
      clock = closes;
      assert.notEqual((await openCompetitionEntry(photoDb, clock))?.number, index + 1);
      clock = Date.parse(window.publishAfter) + 1;
      const rankingPath = workflow + "/shortlist/" + (index + 1);
      const ranking = await command(rankingPath);
      assert.equal(ranking.recommended.length, 1);
      await command(rankingPath + "/select", { version: ranking.version, entryIds: ranking.recommended, automatic: true });
      await command(rankingPath + "/publish", { version: ranking.version + 1 }, 422);
      await command(rankingPath + "/publish", { version: ranking.version + 1, confirmShortfall: true });
      assert.deepEqual((await command(rankingPath)).published, ranking.recommended);
    }
    assert.equal(ids.size, 22);
    const { rows } = await owner.query(`SELECT r.number,count(DISTINCT p.id)::int AS people,count(DISTINCT s.id)::int AS submissions,
      count(i.id)::int AS photos,count(DISTINCT s.entry_key)::int AS dates FROM rounds r JOIN submissions s ON s.round_id=r.id
      JOIN participants p ON p.id=s.participant_id JOIN submission_images i ON i.submission_id=s.id
      WHERE r.competition_id=$1 AND s.status='SUBMITTED' GROUP BY r.number ORDER BY r.number`, [competition.id]);
    assert.deepEqual(rows, [{ number: 1, people: 1, submissions: 8, photos: 16, dates: 8 },
    { number: 2, people: 1, submissions: 7, photos: 14, dates: 7 }, { number: 3, people: 1, submissions: 7, photos: 14, dates: 7 }]);
    assert.equal((await owner.query("SELECT count(*)::int AS n FROM participants WHERE competition_id=$1", [competition.id])).rows[0].n, 1);
    clock = Date.parse(rioEventSchedule.finalOpensAt);
    const final = await openCompetitionEntry(photoDb, clock);
    assert.equal(final.final, true);
    const entry = await submit(final.id, competition.id, registration, phone);
    assert.equal(entry.status, 201, await entry.clone().text());
    const { submissionId } = await entry.json();
    assert.equal((await (await submit(final.id, competition.id, registration, phone)).json()).code, "FINAL_LIMIT_REACHED");
    clock = Date.parse(rioEventSchedule.finalReviewOpensAt) + 1;
    await command(workflow + "/entry/" + submissionId, { action: "score", scale: "equal-tenths-v2", marks, comments: "Final fixture", finalize: true, version: 0 }, 200, "assigned");
    clock = Date.parse(rioEventSchedule.finalShortlistAt) + 1;
    const finalPath = workflow + "/shortlist/final";
    const ranking = await command(finalPath);
    assert.deepEqual(ranking.recommended, [submissionId]);
    await command(finalPath + "/select", { version: ranking.version, entryIds: [submissionId], automatic: true });
    await command(finalPath + "/publish", { version: ranking.version + 1, confirmShortfall: true });
    const resultPath = workflow + "/final";
    await command(resultPath, { action: "save", version: 0, entryIds: [submissionId], resolution: "" });
    await owner.query(`UPDATE participants SET instagram_status='NOT_FOLLOWING'
      WHERE competition_id=$1 AND public_id=$2`, [competition.id, registration.publicId]);
    assert.deepEqual((await command(finalPath)).published, [submissionId]);
    await command(resultPath, { action: "approve", version: 1 });
    clock = Date.parse(rioEventSchedule.resultsAt) + 1;
    await command(resultPath, { action: "publish", version: 2 });
    const updates = await post("/updates", auth);
    assert.equal(updates.status, 200, await updates.clone().text());
    assert.equal((await updates.json()).final.certificate, true);
    const pdf = await post("/certificate", { ...auth, competitionId: competition.id, week: "FINAL" });
    assert.equal(pdf.status, 200);
    assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), "%PDF-");
    await command(lifecycle, { action: "deactivate", revision: 2, confirmName: "25-day isolated fixture" });
  });
  await t.test("exact official test cleanup refuses stale or changed inventories and preserves the official draft", async () => {
    clock = Date.parse("2026-12-19T08:00:00+05:30");
    const fixture = { ...rioEventSchedule, revised: true };
    const official = await command("/official/competitions", { ...fixture, name: "Retained official draft" }, 201);
    const scopes = [];
    for (const suffix of [1, 2, 3]) {
      const name = "Isolated cleanup fixture " + suffix;
      const { id } = await command("/official/competitions", { ...fixture, name }, 201);
      scopes.push({ competitionId: id, name, participantIds: [], roundIds: [], submissionIds: [], images: [], logos: [] });
    }
    const populated = scopes[0];
    const lifecycle = "/official/competitions/" + populated.competitionId + "/lifecycle";
    await command(lifecycle, { action: "activate", judgeId, revision: 1 });
    const round = await openCompetitionEntry(photoDb, clock);
    const phone = "+12025550174";
    const reg = await post("/registrations", {
      ...form, whatsapp: phone, competitionId: populated.competitionId, roundId: round.id,
      instagramProfileUrl: "https://instagram.com/cleanup.fixture/"
    });
    assert.equal(reg.status, 201);
    assert.equal((await submit(round.id, populated.competitionId, await reg.json(), phone)).status, 201);
    await command(lifecycle, { action: "deactivate", revision: 2, confirmName: populated.name });
    await owner.query("UPDATE competitions SET status='COMPLETED' WHERE id=ANY($1::uuid[])", [scopes.map(scope => scope.competitionId)]);
    for (const [table, key] of [["participants", "participantIds"], ["rounds", "roundIds"], ["submissions", "submissionIds"]]) {
      populated[key] = (await owner.query(`SELECT id FROM ${table} WHERE competition_id=$1`, [populated.competitionId])).rows.map(({ id }) => id);
    }
    populated.images = (await owner.query(`SELECT id,submission_id AS "submissionId",object_key AS key FROM submission_images
      WHERE submission_id=ANY($1::uuid[])`, [populated.submissionIds])).rows;
    assert.equal(populated.images.length, 2);
    const logo = { id: randomUUID(), key: "private-photo-tests/isolated-fixture/sponsor.webp" };
    await owner.query(`INSERT INTO competition_sponsors (id,competition_id,name,position,visible,logo_object_key)
      VALUES ($1,$2,'Synthetic sponsor',1,false,$3)`, [logo.id, populated.competitionId, logo.key]);
    populated.logos.push(logo);
    const cleanup = (await readFile(new URL("../deploy/official-test-competition-cleanup.sql", import.meta.url), "utf8"))
      .replace("current_database() <> 'rio_kolam'", "current_database() <> 'postgres'")
      .replace("current_user <> 'rio_migrator'", `current_user <> '${user}'`)
      .replace("67815934-cf56-4bfe-8422-c97fd6200bdf", official.id)
      // Other cases in this shared fixture deliberately record writes years in the future.
      .replace(/SELECT greatest\([\s\S]*?INTO latest;/,
        "SELECT max(updated_at) INTO latest FROM competitions WHERE id=ANY(competition_ids);")
      .replace(/ARRAY\['44bfd32b[^\n]+?\]::uuid\[\]/, "ARRAY[" + scopes.map(scope => scope.competitionId).sort().map(id => "'" + id + "'").join(",") + "]::uuid[]");
    const invoke = (manifest, point) => execFileSync(join(pgBin, process.platform === "win32" ? "psql.exe" : "psql"), ["-X", "-w", "-h", target.host,
      "-p", String(port), "-U", user, "-d", "postgres", "-v", "manifest=" + JSON.stringify(manifest), "-v", "recovery_point=" + point,
      "-v", "approved=DELETE VERIFIED OFFICIAL TEST SCOPES"], { input: cleanup, env: { ...process.env, PGPASSWORD: password }, encoding: "utf8", stdio: "pipe" });
    assert.throws(() => invoke(scopes, new Date(Date.now() - 1_300_000).toISOString()), /fresh recovery evidence/);
    const changed = structuredClone(scopes);
    changed[0].images[0].key += ".unexpected";
    assert.throws(() => invoke(changed, new Date().toISOString()), /Exact row or storage inventory changed/);
    const changedLogo = structuredClone(scopes);
    changedLogo[0].logos[0].key += ".unexpected";
    assert.throws(() => invoke(changedLogo, new Date().toISOString()), /Exact row or storage inventory changed/);
    const before = await owner.query("SELECT * FROM competitions WHERE id=$1", [official.id]);
    invoke(scopes, new Date().toISOString());
    assert.deepEqual((await owner.query("SELECT * FROM competitions WHERE id=$1", [official.id])).rows, before.rows);
    assert.equal((await owner.query("SELECT count(*)::int n FROM competitions WHERE id=ANY($1::uuid[])", [scopes.map(scope => scope.competitionId)])).rows[0].n, 0);
  });
  const purge = (await readFile(new URL("../deploy/demo-competition-cleanup.sql", import.meta.url), "utf8"))
    .replace("current_database() <> 'rio_kolam_client_demo'", "current_database() <> 'postgres'");
  await owner.query("UPDATE submission_images SET object_key=$1 WHERE submission_id=$2",
    ["private-photo-tests/isolated-fixture/one.webp", first.submission]);
  const removeScope = (scope, name, people, submissions, objects, rounds = "{}") => execFileSync(
    join(pgBin, process.platform === "win32" ? "psql.exe" : "psql"), ["-X", "-w", "-h", target.host, "-p", String(port),
    "-U", user, "-d", "postgres", "-v", "scope=" + scope, "-v", "expected_name=" + name, "-v", "approved=DELETE VERIFIED DEMO DATA",
    "-v", "recovery_point=" + new Date().toISOString(), "-v", "expected_participants=" + people,
    "-v", "expected_submissions=" + submissions, "-v", "expected_objects=" + objects, "-v", "legacy_round_ids=" + rounds],
    { input: purge, env: { ...process.env, PGPASSWORD: password }, encoding: "utf8", timeout: 8000 });
  const retainedCount = (await owner.query("SELECT count(*)::int AS n FROM participants WHERE competition_id=$1", [second.id])).rows[0].n;
  removeScope(first.id, "Fixture Competition", 1, 1, 1);
  assert.equal((await owner.query("SELECT count(*)::int AS n FROM competitions WHERE id=$1", [first.id])).rows[0].n, 0);
  assert.equal((await owner.query("SELECT count(*)::int AS n FROM judges")).rows[0].n, 3);
  removeScope("legacy", "Previous Sydney demo", 1, 1, 0, `{${legacy.round}}`);
  assert.equal((await owner.query("SELECT count(*)::int AS n FROM participants WHERE competition_id IS NULL")).rows[0].n, 0);
  assert.equal((await owner.query("SELECT count(*)::int AS n FROM participants WHERE competition_id=$1", [second.id])).rows[0].n, retainedCount);

});
