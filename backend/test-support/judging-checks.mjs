import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import { createAdminAccount } from "../src/admin-auth.ts";
import { adminReadOnlyOptions, createAdminApp } from "../src/admin-server.ts";
import { PrismaClient } from "../src/generated/prisma/client.ts";
import { createPrivateRegistrationApp } from "../src/private-registration-server.ts";
import { participantResults } from "../src/participant-results.ts";
import { privateReturningCodes } from "../src/returning-code-recovery.ts";

export async function exerciseJudging(t, owner, target) {
  const role = "rio_judging_writer";
  await owner.query(await readFile(new URL("../prisma/migrations/20261205010000_judging/migration.sql", import.meta.url), "utf8"));
  await owner.query(`CREATE ROLE ${role} LOGIN PASSWORD '${target.password}'`);
  await owner.query((await readFile(new URL("../deploy/judging-grants.sql", import.meta.url), "utf8")).replace("DATABASE rio_kolam", "DATABASE postgres"));
  const password = randomBytes(24).toString("hex");
  const account = await createAdminAccount("review-admin@example.invalid", password);
  const writer = new PrismaClient({ adapter: new PrismaPg({ ...target, user: role }) });
  const reader = new PrismaClient({ adapter: new PrismaPg({ ...target, user: "rio_admin_reader", options: adminReadOnlyOptions }) });
  const origin = "http://127.0.0.1:3001";
  const policy = { count: 1, certificates: "winners", publish: true, repeatWinners: "allow" };
  const app = createAdminApp({ db: reader, judging: writer, account, origin, resultsPolicy: policy, corrections: true, reviewSafeguards: true,
    signImage: async ({ kind }) => `https://fixture.example.invalid/${kind}` });
  const server = app.listen(0, "127.0.0.1");
  t.after(async () => { await new Promise((resolve) => server.close(resolve)); await Promise.all([writer.$disconnect(), reader.$disconnect()]); });
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}/api/admin`;
  const call = (path, cookie = "", input, requestOrigin = origin) => fetch(base + path, {
    method: input === undefined ? "GET" : "POST", redirect: "manual",
    headers: { Cookie: cookie, ...(input === undefined ? {} : { Origin: requestOrigin, "Content-Type": "application/json" }) },
    ...(input === undefined ? {} : { body: JSON.stringify(input) }),
  });
  const ok = async (path, cookie, input, status = 200) => {
    const result = await call(path, cookie, input);
    assert.equal(result.status, status, path);
    return status === 204 ? undefined : result.json();
  };
  async function login(email, pass, judge = false) {
    const response = await call(judge ? "/auth/judge-login" : "/auth/login", "", { email, password: pass });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).role, judge ? "JUDGE" : "ADMIN");
    return response.headers.get("set-cookie").split(";")[0];
  }
  const admin = await login(account.email, password);
  const first = { name: "Fictional Judge One", email: "first-judge@example.invalid", password, confirmPassword: password, active: true };
  const second = { ...first, name: "Fictional Judge Two", email: "second-judge@example.invalid" };
  const [one, two] = [await ok("/judges", admin, first, 201), await ok("/judges", admin, second, 201)];
  assert.equal((await call("/judges", admin, { ...first, email: first.email.toUpperCase() })).status, 409);
  assert.equal((await call("/judges", admin, { ...second, confirmPassword: "wrong confirmation" })).status, 422);
  assert.equal((await call("/auth/login", "", { email: first.email, password })).status, 401);
  const judgeOne = await login(first.email, password, true);
  let judgeTwo = await login(second.email, password, true);
  assert.equal((await call("/dashboard", judgeOne)).status, 403);
  assert.equal((await call("/judges", judgeOne, first)).status, 403);
  assert.equal((await call("/judging/weeks/1", judgeOne)).status, 403);
  assert.equal((await call("/submissions/RIO001-W1-01", judgeOne)).status, 404);
  await ok("/judging/weeks/1", admin, { judgeIds: [one.id, two.id] }, 204);
  await ok("/judging/weeks/2", admin, { judgeIds: [one.id] }, 204);
  const legacyId = randomUUID();
  const legacyMarks = { creativity: 15, precision: 15, symmetry: 13, skill: 10, appeal: 10 };
  const legacy = await owner.query(`INSERT INTO public.judge_scores
      (id,submission_id,judge_id,marks,total,comments,version,finalized_at,updated_at)
      SELECT $1,s.id,$2,$3,63,'Historical fixture',1,now(),now()
      FROM public.submissions s JOIN public.participants p ON p.id=s.participant_id JOIN public.rounds r ON r.id=s.round_id
      WHERE p.public_id='RIO001' AND r.number=2 AND s.slot=1`, [legacyId, one.id, legacyMarks]);
  assert.equal(legacy.rowCount, 1);
  await owner.query(`INSERT INTO public.judge_score_revisions (score_id,version,marks,total,comments,finalized)
    VALUES ($1,1,$2,63,'Historical fixture',true)`, [legacyId, legacyMarks]);
  await owner.query(await readFile(new URL("../prisma/migrations/20261207000000_weighted_judge_score_precision/migration.sql", import.meta.url), "utf8"));
  await owner.query(await readFile(new URL("../prisma/migrations/20261207010000_weekly_publication/migration.sql", import.meta.url), "utf8"));
  await owner.query((await readFile(new URL("../deploy/event-results-grants.sql", import.meta.url), "utf8"))
    .replace("rio_admin_live_reader, rio_demo_photo_writer", "rio_admin_reader, rio_private_photo_test"));
  await owner.query(await readFile(new URL("../prisma/migrations/20261207020000_demo_recovery_and_score_review/migration.sql", import.meta.url), "utf8"));
  await owner.query((await readFile(new URL("../deploy/demo-corrections-grants.sql", import.meta.url), "utf8"))
    .replaceAll("rio_demo_photo_writer", "rio_private_photo_test"));
  await owner.query(await readFile(new URL("../prisma/migrations/20261207030000_demo_review_safeguards/migration.sql", import.meta.url), "utf8"));
  await owner.query((await readFile(new URL("../deploy/demo-review-grants.sql", import.meta.url), "utf8"))
    .replaceAll("rio_demo_photo_writer", "rio_private_photo_test").replaceAll("rio_admin_live_reader", "rio_admin_reader"));
  await owner.query(await readFile(new URL("../prisma/migrations/20261209000000_photo_match_review/migration.sql", import.meta.url), "utf8"));
  await owner.query("GRANT SELECT ON public.photo_matches TO rio_admin_reader; GRANT SELECT (photo_check_status) ON public.submissions TO rio_admin_reader");
  const third = await ok("/judges", admin, { ...first, email: "fixture-replacement@example.invalid" }, 201);
  await ok(`/judges/${two.id}`, admin, { action: "status", active: false });
  assert.equal((await ok("/judging/weeks/1", admin)).missingJudges.find(({ id }) => id === two.id).canReplace, true);
  const reassign = (from, to) => ({ reassign: { from, to, reason: "Replace an unavailable fixture judge." } });
  assert.equal((await call("/judging/weeks/1", judgeOne, reassign(two.id, third.id))).status, 403);
  await ok("/judging/weeks/1", admin, reassign(two.id, third.id), 204);
  assert.deepEqual(new Set((await ok("/judging/weeks/1", admin)).judgeIds), new Set([one.id, third.id]));
  await ok(`/judges/${third.id}`, admin, { action: "status", active: false });
  await ok(`/judges/${two.id}`, admin, { action: "status", active: true });
  await ok("/judging/weeks/1", admin, reassign(third.id, two.id), 204);
  judgeTwo = await login(second.email, password, true);
  assert.equal((await owner.query("SELECT count(*)::int AS count FROM public.judge_reassignments")).rows[0].count, 2);
  await owner.query(`UPDATE public.submission_images i SET perceptual_hash =
      CASE s.slot WHEN 1 THEN '1234567890abcdef' ELSE '1234567890abcdee' END
    FROM public.submissions s JOIN public.rounds r ON r.id=s.round_id JOIN public.participants p ON p.id=s.participant_id
    WHERE i.submission_id=s.id AND p.public_id='RIO001' AND r.number=1 AND i.kind='MAIN'`);
  await owner.query("SELECT public.check_submission_photos(id) FROM public.submissions WHERE status='SUBMITTED'");
  const detail = await ok("/submissions/RIO001-W1-01", admin);
  const matches = detail.photoMatches;
  assert.equal(detail.photoCheckStatus, "PARTIAL");
  assert.match(detail.next ?? detail.previous, /^RIO\d+-W1-0[12]$/);
  assert.ok(matches.some(({ entry, exact }) => entry === "RIO001-W1-02" && !exact));
  assert.ok(matches.some(({ entry, exact }) => entry === "RIO001-W1-02" && exact));
  assert.ok((await ok("/submissions/RIO001-W1-01", judgeTwo)).photoMatches.some(match => match.entry === "RIO001-W1-02"));
  const remote = await ok("/participants/RIO001", judgeTwo);
  assert.equal(remote.publicId, "RIO001");
  assert.ok(remote.submissions.every((entry) => entry.round.number === 1));
  for (const field of ["email", "whatsapp", "address", "relationName", "locality"]) assert.ok(!(field in remote));
  assert.equal((await ok(`/participants?q=${encodeURIComponent("+12025550100")}`, judgeTwo)).total, 0);
  assert.deepEqual((await ok("/submissions?q=rio001-w1-01", judgeTwo)).rows.map(({ submissionId }) => submissionId), ["RIO001-W1-01"]);
  assert.equal((await call("/submissions/RIO001-W2-01/images/MAIN", judgeTwo)).status, 404);
  assert.equal((await call("/submissions/RIO001-W1-01/images/MAIN", judgeTwo)).status, 302);
  assert.equal((await call("/submissions/RIO001-W1-01/images/VERIFICATION", judgeTwo)).status, 302);

  const entry = "/judging/entries/RIO001-W1-01";
  const scale = "weighted-tenths-v1";
  const firstMarks = { creativity: 1, precision: 0, symmetry: 0, skill: 0, appeal: 0 };
  const secondMarks = { creativity: 0, precision: 0, symmetry: 0, skill: 1, appeal: 0 };
  const partial = { ...firstMarks, appeal: null };
  const save = (marks, version = 0, finalize = true) => ({ scale, marks, comments: "Fictional review", version, finalize });
  assert.equal((await call(entry, admin, save(firstMarks))).status, 403);
  assert.equal((await call(entry, judgeOne, save(firstMarks), "https://wrong.example.invalid")).status, 403);
  for (const appeal of [null, 101, -1, 1.5, "1"]) {
    assert.equal((await call(entry, judgeOne, save({ ...firstMarks, appeal }))).status, 422);
  }
  assert.equal((await call(entry, judgeOne, { ...save(firstMarks), scale: undefined })).status, 422);
  const attempts = await Promise.all([call(entry, judgeOne, save(partial, 0, false)), call(entry, judgeOne, save(partial, 0, false))]);
  assert.deepEqual(attempts.map(({ status }) => status).sort(), [200, 409]);
  assert.deepEqual((await ok(entry, judgeOne)).mine.marks, { creativity: 0.1, precision: 0, symmetry: 0, skill: 0, appeal: null });
  assert.equal((await ok(entry, admin)).summary.average, null);
  assert.equal((await call("/judging/weeks/1", admin, { judgeIds: [one.id] })).status, 409);
  const independent = await ok(entry, judgeTwo);
  assert.deepEqual(Object.keys(independent).sort(), ["canEditFinalized", "mine", "rubric", "scale"]);
  assert.equal(independent.mine, null);
  assert.equal((await ok(entry, judgeOne, save(firstMarks, 1))).total, 0.025);
  const provisional = (await ok(entry, admin)).summary;
  assert.deepEqual(provisional, { required: 2, completed: 1, pending: 1, average: 0.025, status: "PROVISIONAL" });
  assert.ok((await ok("/results/1", admin)).incomplete > 0);
  assert.equal((await call("/results/1", judgeOne)).status, 403);
  assert.equal((await ok(entry, judgeTwo, save(secondMarks))).total, 0.015);
  assert.deepEqual((await ok(entry, admin)).summary, { required: 2, completed: 2, pending: 0, average: 0.02, status: "FINAL" });
  assert.equal((await call(entry, judgeOne, save(secondMarks, 2))).status, 422);
  assert.equal((await ok("/submissions?review=reviewed", judgeOne)).total, 2);

  const entryTwo = "/judging/entries/RIO001-W1-02";
  await ok(entryTwo, judgeOne, save(firstMarks));
  await ok(entryTwo, judgeTwo, save(secondMarks));
  const week = await ok("/judging/weeks/1", admin);
  const related = week.rows.filter(({ participantId }) => participantId === "RIO001");
  assert.equal(related.length, 2);
  assert.equal(related.filter(({ highest }) => highest).length, 2);
  const otherWeek = await ok("/judging/weeks/2", admin);
  assert.equal(otherWeek.rows.find(({ highest }) => highest).average, 6.3);
  const historical = (await ok("/judging/entries/RIO001-W2-01", judgeOne)).mine;
  assert.equal(historical.legacy, true);
  assert.equal(historical.total, 6.3);
  assert.equal(historical.marks.skill, 100 / 15);
  assert.deepEqual((await owner.query("SELECT total, marks FROM public.judge_score_revisions WHERE score_id=$1", [legacyId])).rows[0],
    { total: "63.00", marks: legacyMarks });
  assert.equal((await owner.query(`SELECT count(*)::int AS count FROM public.judge_score_revisions
    WHERE total=0.25 AND marks->'criteria'->>'creativity'='1'`)).rows[0].count, 3);
  assert.equal(Number((await owner.query("SELECT count(*) FROM public.judge_score_revisions")).rows[0].count), 6);

  await ok(`/judges/${two.id}`, admin, { action: "status", active: false });
  assert.equal((await call("/auth/me", judgeTwo)).status, 401);
  assert.equal((await call("/auth/judge-login", "", { email: second.email, password })).status, 401);
  assert.equal((await ok(entry, admin)).summary.average, 0.02);
  await ok(`/judges/${two.id}`, admin, { action: "status", active: true });
  const previous = await login(second.email, password, true);
  const replacement = randomBytes(24).toString("hex");
  await ok(`/judges/${two.id}`, admin, { action: "password", password: replacement, confirmPassword: replacement });
  assert.equal((await call("/auth/me", previous)).status, 401);
  const currentJudgeTwo = await login(second.email, replacement, true);

  const results = "/results/1";
  const publicResults = base.replace("/api/admin", "/api/event/winners");
  const ranking = await ok(results, admin);
  const ranked = ranking.rows.find(({ participantId }) => participantId === "RIO001");
  assert.equal(ranked.average, 0.02);
  assert.equal(ranked.tied, true);
  assert.deepEqual([...ranked.entryIds].sort(), ["RIO001-W1-01", "RIO001-W1-02"]);
  assert.deepEqual(await (await fetch(publicResults)).json(), []);
  const selection = { action: "save", entryIds: ["RIO001-W1-01"], version: 0, resolution: "Fixture tie reviewed." };
  assert.equal((await call(results, admin, selection)).status, 409);
  const remaining = await owner.query(`SELECT p.public_id,s.slot FROM public.submissions s
    JOIN public.rounds r ON r.id=s.round_id JOIN public.participants p ON p.id=s.participant_id
    WHERE r.number=1 AND s.status='SUBMITTED' AND p.public_id<>'RIO001'`);
  const zero = { creativity: 0, precision: 0, symmetry: 0, skill: 0, appeal: 0 };
  for (const { public_id: id, slot } of remaining.rows) {
    await ok(`/judging/entries/${id}-W1-0${slot}`, judgeOne, save(zero));
    await ok(`/judging/entries/${id}-W1-0${slot}`, currentJudgeTwo, save(zero));
  }
  await owner.query("UPDATE public.rounds SET status='CLOSED', opens_at=now()-interval '2 days', closes_at=now()-interval '1 day' WHERE number=1");
  assert.equal((await call(results, admin, { ...selection, resolution: "" })).status, 422);
  const draft = await ok(results, admin, selection);
  assert.equal(draft.state, "DRAFT");
  assert.equal((await call(results, admin, { action: "publish", version: draft.version })).status, 409);
  const approved = await ok(results, admin, { action: "approve", version: draft.version });
  assert.equal((await ok(entry, judgeOne)).canEditFinalized, true);
  const revision = { ...save({ ...firstMarks, creativity: 2 }, 2), reason: "Corrected a transcription error." };
  assert.equal((await ok(entry, judgeOne, revision)).total, 0.05);
  assert.equal((await ok(entry, admin)).summary.average, 0.0325);
  assert.equal((await call(results, admin, { action: "publish", version: approved.version })).status, 409);
  const invalidated = (await ok(results, admin)).publication;
  assert.equal(invalidated.state, "DRAFT");
  assert.deepEqual(invalidated.winners, []);
  assert.equal((await owner.query("SELECT count(*)::int AS count FROM public.judge_score_revisions WHERE reason=$1", [revision.reason])).rows[0].count, 1);
  const savedAgain = await ok(results, admin, { ...selection, version: invalidated.version });
  const approvedAgain = await ok(results, admin, { action: "approve", version: savedAgain.version });
  assert.deepEqual(await (await fetch(publicResults)).json(), []);
  const publications = await Promise.all([ok(results, admin, { action: "publish", version: approvedAgain.version }),
    ok(results, admin, { action: "publish", version: approvedAgain.version })]);
  assert.deepEqual(publications[0], publications[1]);
  assert.deepEqual(await (await fetch(publicResults)).json(), [{ week: 1, winners: [{ participantId: "RIO001", place: 1 }] }]);
  await assert.rejects(owner.query("UPDATE public.weekly_publications SET version=version+1"), { code: "23514" });
  assert.equal((await ok(entry, judgeOne)).canEditFinalized, true);
  const correction = { judgeId: one.id, reason: "Published review requires a documented follow-up." };
  assert.equal((await call(entry + "/correction", judgeOne, correction)).status, 403);
  assert.equal((await call(entry + "/correction", admin, correction)).status, 403);
  assert.equal((await call(entry + "/correction", "", correction)).status, 401);
  await ok(entry, judgeOne, { ...revision, version: 3 });

  // Seed a historical override as the fixture owner, which tests legacy retention without granting the API edit authority.
  await owner.query(`INSERT INTO public.published_score_amendments
    (round_id,score_id,proposed_by,approved_by,approved_at,reason,marks,total)
    SELECT s.round_id,j.id,$1,$1,now(),$2,j.marks,2.25 FROM public.judge_scores j
    JOIN public.submissions s ON s.id=j.submission_id
    WHERE s.slot=1 AND s.participant_id=(SELECT id FROM public.participants WHERE public_id='RIO001')
      AND s.round_id=(SELECT id FROM public.rounds WHERE number=1) AND j.judge_id=$3`, [account.email, correction.reason, one.id]);
  const savedCorrection = (await ok(entry, admin)).corrections[0];
  assert.equal(savedCorrection.approvedBy, account.email);
  assert.equal(savedCorrection.reason, correction.reason);
  assert.equal((await ok(entry, judgeOne)).legacyConflict, true);
  assert.equal((await call(entry, judgeOne, { ...revision, version: 4 })).status, 409);
  assert.deepEqual(await (await fetch(publicResults)).json(), [{ week: 1, winners: [{ participantId: "RIO001", place: 1 }] }]);
  assert.equal((await ok(entry, admin)).summary.average, 0.12);
  const revisionDraft = (await ok(results, admin)).publication;
  assert.equal(revisionDraft.state, "DRAFT");
  const amended = await ok(results, admin, { ...selection, version: revisionDraft.version });
  const approvedAmendment = await ok(results, admin, { action: "approve", version: amended.version });
  await ok(results, admin, { action: "publish", version: approvedAmendment.version });
  assert.equal((await owner.query("SELECT count(*)::int AS count FROM public.weekly_publication_amendments WHERE state='PUBLISHED'")).rows[0].count, 1);
  assert.equal((await owner.query("SELECT count(*)::int AS count FROM public.weekly_publications WHERE state='PUBLISHED'")).rows[0].count, 1);

  const photoDb = new PrismaClient({ adapter: new PrismaPg({ ...target, user: "rio_private_photo_test" }) });
  const operator = randomBytes(32).toString("base64url");
  const privateServer = createPrivateRegistrationApp(photoDb.participant, { token: operator, fixtures: new Set(), expiresAt: Infinity },
    Date.now, undefined, participantResults(photoDb, false, policy), privateReturningCodes(photoDb)).listen(0, "127.0.0.1");
  t.after(async () => { await new Promise((resolve) => privateServer.close(resolve)); await photoDb.$disconnect(); });
  await once(privateServer, "listening");
  const privateCall = (operation, whatsapp, week, token = operator) => fetch(
    `http://127.0.0.1:${privateServer.address().port}/api/private-results/${operation}`, {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ publicId: "RIO001", whatsapp, week }),
    });
  assert.equal((await privateCall("certificate", "+12025550100", 1, "wrong")).status, 401);
  assert.equal((await privateCall("certificate", "+12025550101", 1)).status, 401);
  assert.equal((await privateCall("certificate", "+12025550100", 2)).status, 404);
  const updates = await privateCall("updates", "+12025550100");
  assert.equal(updates.status, 200);
  assert.deepEqual((await updates.json()).weeks, [{ week: 1, place: 1, certificate: true }]);
  const pdf = await privateCall("certificate", "+12025550100", 1);
  assert.equal(pdf.status, 200);
  const filename = pdf.headers.get("content-disposition");
  assert.match(filename, /RIO-2026-W1-P1-RIO001\.pdf/);
  assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), "%PDF-");
  assert.equal((await call("/results/1/certificate/1", judgeOne)).status, 403);
  assert.equal((await call("/results/1/certificate/1")).status, 401);
  assert.equal((await call("/results/1/certificate/2", admin)).status, 404);
  const adminPdf = await call("/results/1/certificate/1", admin);
  assert.equal(adminPdf.status, 200);
  assert.equal(adminPdf.headers.get("content-disposition"), filename);

  const mobile = "+916000000099";
  await owner.query("UPDATE public.participants SET whatsapp=$1 WHERE public_id='RIO001'", [mobile]);
  const recovery = (operation, payload, token = operator) => fetch(
    `http://127.0.0.1:${privateServer.address().port}/api/returning-codes/${operation}`, {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(payload),
    });
  const proof = { publicId: "RIO001", whatsapp: mobile, code: "legacy-fixture-proof", legacy: true };
  assert.equal((await recovery("verify", proof)).status, 204);
  assert.equal((await recovery("request", { whatsapp: mobile }, "wrong")).status, 401);
  for (const publicId of ["RIO002", "RIO001", undefined]) {
    assert.equal((await recovery("request", { whatsapp: mobile, publicId })).status, 202);
  }
  const queue = await ok("/recovery", admin);
  assert.equal(queue.rows.length, 1);
  assert.equal((await call("/recovery", judgeOne)).status, 403);
  const recover = "/recovery/" + queue.rows[0].id;
  const request = { password, verification: "Compared with the consented fixture record." };
  assert.equal((await call(recover, admin, { ...request, password: "wrong" })).status, 401);
  const issued = await ok(recover, admin, request);
  assert.equal(issued.whatsapp, mobile);
  assert.equal((await call(recover, admin, request)).status, 409);
  assert.equal((await recovery("verify", proof)).status, 401);
  assert.equal((await recovery("verify", { ...proof, legacy: false, code: issued.code })).status, 204);
  assert.ok(!JSON.stringify(await ok("/recovery", admin)).includes(issued.code));

  const conn = new pg.Client({ ...target, user: role });
  await conn.connect();
  try {
    await assert.rejects(conn.query("SELECT whatsapp FROM public.participants"), { code: "42501" });
    await assert.rejects(conn.query("UPDATE public.judge_scores SET total = 1 WHERE finalized_at IS NOT NULL"), { code: "23514" });
    await assert.rejects(conn.query("UPDATE public.judge_score_revisions SET total = 1"), { code: "42501" });
  } finally { await conn.end(); }
}
