import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import pg from "pg";
import { featureEnabled } from "../src/backend-config.ts";
import { participantResults } from "../src/participant-results.ts";
import { createPrivateRegistrationApp } from "../src/private-registration-server.ts";
import { createPrivateWebsiteAdapterApp } from "../src/private-website-adapter.ts";
import { closedWeek, officialDatabase, submittedEntry } from "../test-support/official-database.mjs";

const pgBin = process.env.RIO_PRIVATE_TEST_PG_BIN;
const site = "https://event.riochildrenshospital.com";
const policy = { count: 3, certificates: "disabled", repeatWinners: "allow", publish: true };
const serviceToken = randomBytes(32).toString("base64url");
const gatewayToken = randomBytes(32).toString("hex");

async function serve(t, app) {
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }));
  await once(server, "listening");
  return `http://127.0.0.1:${server.address().port}`;
}

function gateway(t, upstreamBaseUrl, { operatorToken = serviceToken, fetchImpl } = {}) {
  return serve(t, createPrivateWebsiteAdapterApp({
    adapterOrigin: site, allowedOrigins: [site], upstreamBaseUrl, upstreamOrigin: "http://127.0.0.1:4401", operatorToken, staticDir: ".",
    participantWorkflow: true, clientWorkflow: true, indianMobiles: true,
    hosted: { gatewayOrigin: "https://gateway.example", token: gatewayToken, returningKey: randomBytes(32).toString("base64url"), official: true, recovery: true },
  }, fetchImpl).app);
}

function captureWarnings(t) {
  const lines = [];
  t.mock.method(console, "warn", (...values) => lines.push(values.join(" ")));
  return { lines, take: () => lines.splice(0).join("\n") };
}

async function lookup(base, registrationId, whatsapp) {
  const response = await fetch(`${base}/api/private-test/updates`, {
    method: "POST", headers: { Origin: site, "Content-Type": "application/json", Authorization: `Bearer ${gatewayToken}` },
    body: JSON.stringify({ registrationId, whatsapp }),
  });
  const body = await response.text();
  return { status: response.status, body, type: response.headers.get("content-type"), json: () => JSON.parse(body) };
}

test("startup warns once for each event feature that is off", (t) => {
  const warnings = captureWarnings(t);
  for (const [flag, code] of [["RIO_EVENT_PARTICIPANT_UPDATES_ENABLED", "PARTICIPANT_UPDATES_DISABLED"], ["RIO_EVENT_PUBLICATION_ENABLED", "PUBLICATION_DISABLED"]]) {
    assert.equal(featureEnabled({ [flag]: "true" }, flag), true);
    assert.equal(warnings.lines.length, 0);
    for (const value of [undefined, "false", "TRUE"]) {
      assert.equal(featureEnabled({ [flag]: value }, flag), false);
      assert.match(warnings.take(), new RegExp(`^RIO startup warning: code=${code} ${flag} is not "true"\\.`));
    }
  }
});

test("gateway gives each service failure its own log code without personal data", async (t) => {
  const warnings = captureWarnings(t);
  const cases = [
    ["UPDATES_SERVICE_AUTH_FAILED", 503, async () => Response.json({ code: "UNAUTHORIZED" }, { status: 401 })],
    ["UPDATES_NOT_MATCHED", 401, async () => new Response("Unauthorized", { status: 401 })],
    ["UPDATES_ROUTE_MISSING", 404, async () => new Response("Cannot POST", { status: 404 })],
    ["UPDATES_SERVICE_FAILED", 503, async () => Response.json({ code: "PARTICIPANT_RESULTS_UNAVAILABLE" }, { status: 503 })],
    ["UPDATES_SERVICE_UNREACHABLE", 503, async () => { throw new TypeError("fetch failed"); }],
    ["UPDATES_SERVICE_TIMEOUT", 503, async () => { throw new DOMException("Timed out", "TimeoutError"); }],
    ["UPDATES_RESPONSE_INVALID", 503, async () => new Response("not json", { status: 200 })],
  ];
  for (const [code, status, reply] of cases) {
    const base = await gateway(t, "http://127.0.0.1:4001", {
      fetchImpl: async (url) => String(url).endsWith("/api/official-profile") ? Response.json({ official: true }) : reply(),
    });
    assert.equal((await lookup(base, "RIO420", "9000000001")).status, status, code);
    assert.equal(warnings.take(), `RIO participant updates gateway failed: code=${code} status=${status}`);
  }
  const offline = await gateway(t, "http://127.0.0.1:4001", { fetchImpl: async () => { throw new TypeError("fetch failed"); } });
  assert.equal((await lookup(offline, "RIO420", "9000000001")).status, 503);
  assert.equal(warnings.take(), "RIO participant updates gateway failed: code=UPDATES_PROFILE_CHECK_FAILED status=503");

  const limited = await gateway(t, "http://127.0.0.1:4001", {
    fetchImpl: async (url) => Response.json(String(url).endsWith("/api/official-profile") ? { official: true } : { registered: true }),
  });
  for (let attempt = 0; attempt < 15; attempt++) assert.equal((await lookup(limited, "RIO420", "9000000001")).status, 200);
  assert.equal(warnings.lines.length, 0);
  assert.equal((await lookup(limited, "RIO420", "9000000001")).status, 429);
  assert.equal(warnings.take(), "RIO participant updates gateway failed: code=UPDATES_RATE_LIMITED status=429");
});

test("Participant Updates reports every state through the gateway with the official database roles", {
  skip: pgBin ? false : "Set RIO_PRIVATE_TEST_PG_BIN to the local PostgreSQL 17 bin directory", timeout: 60_000,
}, async (t) => {
  const { owner, connect } = await officialDatabase(t, pgBin);
  const week = await closedWeek(owner);
  const shortlisted = await submittedEntry(owner, week, "RIO420", "+919000000001");
  const other = await submittedEntry(owner, week, "RIO421", "+919000000002");
  const draft = await closedWeek(owner, { status: "DRAFT" });
  const hidden = await submittedEntry(owner, draft, "RIO422", "+919000000003");
  const photo = connect("rio_official_photo_writer");
  const results = (db) => participantResults(db, true, policy, false, true, true, true, true);
  const service = (db, router) => serve(t, createPrivateRegistrationApp(db.participant, {
    token: serviceToken, fixtures: new Set(), expiresAt: Infinity, indianMobiles: true, clientWorkflow: true, official: true, competitionDb: photo,
  }, Date.now, undefined, router));
  const enabled = await service(photo, results(photo));
  const base = await gateway(t, enabled);
  const warnings = captureWarnings(t);

  await t.test("pending before publication, accepting the ID and mobile formats people type", async () => {
    for (const [id, mobile] of [["RIO420", "+919000000001"], [" rio420 ", "90000 00001"]]) {
      const reply = await lookup(base, id, mobile);
      assert.equal(reply.status, 200, reply.body);
      assert.deepEqual(reply.json().entries.map(({ submissionId, status, underReview }) => ({ submissionId, status, underReview })),
        [{ submissionId: "RIO420-W1-01", status: "PENDING", underReview: true }]);
    }
    assert.equal(warnings.lines.length, 0);
  });

  await t.test("unknown IDs, wrong mobiles and unopened competitions share one public response", async () => {
    const replies = [];
    for (const [id, mobile, code] of [
      ["RIO999", shortlisted.whatsapp, "PARTICIPANT_ID_UNKNOWN"],
      [shortlisted.publicId, other.whatsapp, "PARTICIPANT_MOBILE_MISMATCH"],
      [hidden.publicId, hidden.whatsapp, "PARTICIPANT_COMPETITION_UNAVAILABLE"],
    ]) {
      const { status, body, type } = await lookup(base, id, mobile);
      replies.push({ status, body, type });
      const logged = warnings.take();
      assert.equal(logged, `RIO participant updates failed: code=${code} status=401\n` +
        "RIO participant updates gateway failed: code=UPDATES_NOT_MATCHED status=401");
      assert.doesNotMatch(logged, /RIO\d|9000000|Synthetic/);
    }
    replies.push(await lookup(base, "not an ID", shortlisted.whatsapp).then(({ status, body, type }) => ({ status, body, type })));
    assert.match(warnings.take(), /code=UPDATES_INPUT_INVALID status=401$/);
    for (const reply of replies) assert.deepEqual(reply, { status: 401, body: "Unauthorized", type: replies[0].type });
  });

  await t.test("unknown IDs and wrong mobiles run the same database statements", async (countTest) => {
    const statements = [];
    const query = pg.Client.prototype.query;
    countTest.mock.method(pg.Client.prototype, "query", function (...args) {
      statements.push((typeof args[0] === "string" ? args[0] : args[0].text).replace(/\s+/g, " ").trim());
      return query.apply(this, args);
    });
    const runs = [];
    for (const [id, mobile] of [["RIO999", shortlisted.whatsapp], [shortlisted.publicId, other.whatsapp], [hidden.publicId, hidden.whatsapp]]) {
      statements.length = 0;
      assert.equal((await lookup(base, id, mobile)).status, 401);
      runs.push([...statements]);
    }
    assert.ok(runs[0].filter((sql) => sql.startsWith("SELECT")).length >= 2);
    assert.deepEqual(runs[1], runs[0]);
    assert.deepEqual(runs[2], runs[0]);
    countTest.diagnostic(`${runs[0].length} statements each: ${runs[0].map((sql) => sql.slice(0, 24)).join(" | ")}`);
    warnings.take();
  });

  await t.test("shortlisted and not shortlisted after publication", async () => {
    await owner.query(`INSERT INTO scored_shortlist_versions(round_id,version,state,entries,recorded_by) VALUES($1,1,'PUBLISHED',$2,'admin@example.invalid')`,
      [week.roundId, JSON.stringify([{ participantId: shortlisted.publicId, submissionId: shortlisted.reference, sum: 8000, criteria: [] }])]);
    const states = [];
    for (const person of [shortlisted, other]) states.push((await lookup(base, person.publicId, person.whatsapp)).json().entries[0].status);
    assert.deepEqual(states, ["SHORTLISTED", "NOT_SHORTLISTED"]);
    assert.equal(warnings.lines.length, 0);
  });

  await t.test("feature off", async () => {
    const reply = await lookup(await gateway(t, await service(photo)), shortlisted.publicId, shortlisted.whatsapp);
    assert.equal(reply.status, 404);
    assert.equal(warnings.take(), "RIO participant updates gateway failed: code=UPDATES_DISABLED status=404");
  });

  await t.test("a rejected service token is not blamed on the participant", async () => {
    const reply = await lookup(await gateway(t, enabled, { operatorToken: randomBytes(32).toString("base64url"),
      fetchImpl: (url, options) => String(url).endsWith("/api/official-profile") ? Promise.resolve(Response.json({ official: true })) : fetch(url, options) }),
    shortlisted.publicId, shortlisted.whatsapp);
    assert.equal(reply.status, 503);
    assert.equal(warnings.take(), "RIO participant updates gateway failed: code=UPDATES_SERVICE_AUTH_FAILED status=503");
  });

  await t.test("database failures are logged with a code and no query or participant details", async () => {
    const unreachable = connect("rio_official_photo_writer", { port: 1, connectionTimeoutMillis: 500 });
    const denied = connect("rio_official_photo_writer");
    await owner.query("REVOKE SELECT ON competitions FROM rio_official_photo_writer; REVOKE SELECT (id) ON competitions FROM rio_official_photo_writer");
    for (const db of [unreachable, denied]) {
      const reply = await lookup(await gateway(t, await service(photo, results(db)), {
        fetchImpl: (url, options) => String(url).endsWith("/api/official-profile") ? Promise.resolve(Response.json({ official: true })) : fetch(url, options),
      }), shortlisted.publicId, shortlisted.whatsapp);
      assert.equal(reply.status, 503);
      assert.match(warnings.take(), /^RIO participant updates failed: code=PARTICIPANT_DATABASE_FAILED status=503 detail=[A-Z0-9_]+\nRIO participant updates gateway failed: code=UPDATES_SERVICE_FAILED status=503$/);
    }
  });
});
