import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import http from "node:http";
import { tmpdir } from "node:os";
import { test } from "node:test";
import express from "express";
import sharp from "sharp";
import { boundedPhotoUpload } from "../src/bounded-photo-upload.ts";
import { openCompetitionEntry } from "../src/competition-entry.ts";
import { largePhotoBytes } from "../src/photo-upload-limits.ts";
import { privatePhotoRoutes } from "../src/private-photo-routes.ts";
import { createPrivatePhotoSubmissions, PrivatePhotoError } from "../src/private-photo-submissions.ts";
import { createPrivateRegistrationApp } from "../src/private-registration-server.ts";
import { applyGatewayTimeouts, createPrivateWebsiteAdapterApp } from "../src/private-website-adapter.ts";
import { closedWeek, officialDatabase, submittedEntry } from "../test-support/official-database.mjs";

const pgBin = process.env.RIO_PRIVATE_TEST_PG_BIN;
const pause = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

async function serve(t, app) {
  const server = app.listen(0, "127.0.0.1");
  t.after(() => { server.closeAllConnections(); server.close(); });
  await once(server, "listening");
  return { server, origin: `http://127.0.0.1:${server.address().port}` };
}

// Starts a request and leaves its body unfinished, like a phone with a weak signal.
function unfinished(origin, length = 1000) {
  const request = http.request(origin, { method: "POST", headers: { "Content-Type": "image/jpeg", "Content-Length": length } });
  const answer = new Promise((resolve) => {
    request.on("response", (response) => { response.resume(); resolve(response.statusCode); });
    request.on("error", () => resolve("DROPPED"));
  });
  request.write("x");
  return { request, answer };
}

test("phones that are still sending do not block other participants", { timeout: 8000 }, async (t) => {
  const app = express();
  let peak = 0;
  let active = 0;
  app.post("/", boundedPhotoUpload(1000, async (_request, response) => {
    peak = Math.max(peak, ++active);
    await pause(20);
    active--;
    response.sendStatus(201);
  }, "image/jpeg", { capacity: 6, timeoutMs: 2000, maxBytes: 8000 }));
  const { origin } = await serve(t, app);
  const slow = [unfinished(origin), unfinished(origin), unfinished(origin)];
  await pause(50);
  const send = () => fetch(origin, { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: "photo" });
  assert.deepEqual((await Promise.all([send(), send(), send(), send()])).map(({ status }) => status), [201, 201, 201, 201]);
  assert.equal(peak, 2);
  for (const { request } of slow) request.end("x".repeat(999));
  assert.deepEqual(await Promise.all(slow.map(({ answer }) => answer)), [201, 201, 201]);
});

test("waiting uploads stay within the memory budget and stalled ones are dropped", { timeout: 8000 }, async (t) => {
  const app = express();
  app.post("/", boundedPhotoUpload(1000, (_request, response) => response.sendStatus(201), "image/jpeg",
    { capacity: 18, timeoutMs: 2000, maxBytes: 2500, idleMs: 200 }));
  const { origin } = await serve(t, app);
  const send = (body) => fetch(origin, { method: "POST", headers: { "Content-Type": "image/jpeg" }, body });
  const stalled = [unfinished(origin), unfinished(origin)];
  await pause(50);
  assert.equal((await send("x".repeat(400))).status, 201);
  assert.equal((await send("x".repeat(600))).status, 429);
  assert.deepEqual(await Promise.all(stalled.map(({ answer }) => answer)), ["DROPPED", "DROPPED"]);
  assert.equal((await send("x".repeat(600))).status, 201);
  assert.equal((await send("x".repeat(1001))).status, 413);

  const moving = unfinished(origin, 6);
  for (let sent = 1; sent < 5; sent++) { await pause(100); moving.request.write("x"); }
  moving.request.end("x");
  assert.equal(await moving.answer, 201, "an upload that keeps moving outlives the idle limit");
});

test("the gateway receives photos for as long as Railway allows", () => {
  const server = http.createServer();
  applyGatewayTimeouts(server);
  assert.equal(server.requestTimeout, 300_000);
  assert.ok(server.headersTimeout <= 60_000);
});

test("retries after a lost answer or a busy service never create a second entry", {
  skip: pgBin ? false : "Set RIO_PRIVATE_TEST_PG_BIN to the local PostgreSQL 17 bin directory", timeout: 60_000,
}, async (t) => {
  const { owner, connect } = await officialDatabase(t, pgBin);
  const week = await closedWeek(owner);
  await owner.query("UPDATE rounds SET status='OPEN', closes_at=now()+interval '2 days' WHERE id=$1", [week.roundId]);
  await owner.query("UPDATE competition_round_settings SET closes_at=now()+interval '2 days', publish_after=now()+interval '2 days' WHERE competition_id=$1", [week.competitionId]);
  const person = await submittedEntry(owner, week, "RIO501", "+919000000501");
  await owner.query("DELETE FROM submissions");
  await owner.query("UPDATE participants SET instagram_confirmed_at=now(), photo_usage_consent=false, photo_usage_recorded_at=now()");
  const db = connect("rio_official_photo_writer", { max: 4 });
  const stored = new Map();
  const storage = { async put(key, photo) { await pause(150); stored.set(key, photo); }, async remove(key) { stored.delete(key); } };
  const openRound = async () => {
    const round = await openCompetitionEntry(db, Date.now());
    if (!round) throw new PrivatePhotoError(409, "ROUND_CLOSED");
    return { ...round, service: createPrivatePhotoSubmissions({ prisma: db, storage, roundId: round.id, competitionId: round.competitionId,
      revised: round.revised, final: round.final, finalEntryPolicy: round.finalEntryPolicy, official: true, scheduled: true, clientWorkflow: true, allowParticipant: () => true }) };
  };
  let busyChecks = 0;
  const token = randomBytes(32).toString("base64url");
  const expiresAt = Date.now() + 86_400_000;
  const upstreamOrigin = "http://127.0.0.1:4401";
  const routes = privatePhotoRoutes(undefined, { token, expiresAt, origin: upstreamOrigin, now: Date.now, openRound, indianMobiles: true,
    privateMemberLookup: true, profileDb: db, maximumFileBytes: largePhotoBytes, personDetector: async () => "present" });
  const upstream = await serve(t, createPrivateRegistrationApp(db.participant, { token, fixtures: new Set(), expiresAt, demoDeadline: expiresAt,
    clientWorkflow: true, flexibleSynthetic: true, indianMobiles: true, competitionDb: db }, Date.now, routes, undefined, undefined, openRound));
  const adapter = createPrivateWebsiteAdapterApp({ upstreamBaseUrl: upstream.origin, upstreamOrigin, operatorToken: token, staticDir: tmpdir(),
    participantWorkflow: true, clientWorkflow: true, indianMobiles: true, maxPhotoBytes: largePhotoBytes },
  (url, options) => url.endsWith("/api/private-photo-submissions") && busyChecks-- > 0
    ? Promise.resolve(Response.json({ code: "PHOTO_UPLOAD_BUSY" }, { status: 429 })) : fetch(url, options));
  const gateway = await serve(t, adapter.app);
  adapter.setListeningPort(gateway.server.address().port);

  const picture = (background) => sharp({ create: { width: 64, height: 64, channels: 3, background } }).jpeg().toBuffer();
  const [kolam, verification] = [await picture("#a85900"), await picture("#244287")];
  const send = (key, signal) => {
    const body = new FormData();
    body.append("publicId", person.publicId);
    body.append("kolam", new Blob([kolam], { type: "image/jpeg" }), "kolam.jpg");
    body.append("verification", new Blob([verification], { type: "image/jpeg" }), "person.jpg");
    return fetch(gateway.origin + "/api/private-test/submissions", { method: "POST", body, signal, headers: {
      Origin: gateway.origin, "Idempotency-Key": key, "X-RIO-Participant-Id": person.publicId, "X-RIO-Participant-Mobile": person.whatsapp,
      "X-RIO-Competition": week.competitionId, "X-RIO-Round": week.roundId } });
  };
  const entries = async () => (await owner.query("SELECT status, count(*)::int AS n FROM submissions GROUP BY status")).rows;

  const key = randomUUID();
  await assert.rejects(send(key, AbortSignal.timeout(100)), { name: "TimeoutError" });
  const retries = await Promise.all([send(key), send(key)]);
  assert.ok(retries.every(({ status }) => [200, 201].includes(status)), retries.map(({ status }) => status).join());
  const references = await Promise.all(retries.map(async (response) => (await response.json()).submissionId));
  assert.equal(new Set(references).size, 1);
  assert.deepEqual(await entries(), [{ status: "SUBMITTED", n: 1 }]);
  assert.deepEqual([...stored.values()].map(({ body }) => body).sort(Buffer.compare), [kolam, verification].sort(Buffer.compare), "originals are stored unchanged");

  // A reloaded page has a new key, so the daily limit is what prevents a duplicate.
  const reloaded = await send(randomUUID());
  assert.equal(reloaded.status, 409);
  assert.equal((await reloaded.json()).code, "DAILY_LIMIT_REACHED");

  busyChecks = 2;
  assert.equal((await send(key)).status, 200, "the gateway waits out a busy service instead of asking for the photos again");
  assert.deepEqual(await entries(), [{ status: "SUBMITTED", n: 1 }]);
});
