import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import express from "express";
import { createAdminAccount } from "../src/admin-auth.ts";
import { createAdminApp } from "../src/admin-server.ts";
import { revisedRubric, revisedScale } from "../src/judging.ts";
import { participantResults } from "../src/participant-results.ts";
import { assignedJudge, closedWeek, officialDatabase, submittedEntry } from "../test-support/official-database.mjs";

const pgBin = process.env.RIO_PRIVATE_TEST_PG_BIN;
const origin = "http://127.0.0.1:3001";

async function serve(t, app) {
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }));
  await once(server, "listening");
  return `http://127.0.0.1:${server.address().port}`;
}

test("revised shortlist goes from scoring to Participant Updates and explains every blocked publication", {
  skip: pgBin ? false : "Set RIO_PRIVATE_TEST_PG_BIN to the local PostgreSQL 17 bin directory", timeout: 60_000,
}, async (t) => {
  const { owner, connect } = await officialDatabase(t, pgBin);
  const week = await closedWeek(owner, { limit: 10 });
  const people = [];
  for (const n of [0, 1, 2, 3]) people.push(await submittedEntry(owner, week, `RIO42${n}`, `+91900000000${n}`));
  const judge = await assignedJudge(owner, week);
  const adminPassword = randomBytes(24).toString("hex");
  const account = await createAdminAccount("admin@example.invalid", adminPassword);
  const policy = { count: 3, certificates: "disabled", repeatWinners: "allow", publish: true };
  const admin = await serve(t, createAdminApp({
    db: connect("rio_official_admin_reader"), judging: connect("rio_official_judging_writer"), account, origin,
    clientWorkflow: true, weeklyScoring: true, reusable: true, official: true, corrections: true, reviewSafeguards: true,
    resultsPolicy: policy, officialCompetitionId: week.competitionId,
  }));
  const updates = await serve(t, express().use(participantResults(connect("rio_official_photo_writer"), true, policy, false, true, true, true, true)));

  async function login(path, email, password) {
    const response = await fetch(`${admin}/api/admin${path}`, { method: "POST",
      headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify({ email, password }) });
    assert.equal(response.status, 200);
    return response.headers.get("set-cookie").split(";")[0];
  }
  const staff = { admin: await login("/auth/login", account.email, adminPassword), judge: await login("/auth/judge-login", judge.email, judge.password) };
  async function call(who, path, body, expected = 200) {
    const response = await fetch(`${admin}/api/admin${path}`, { method: body ? "POST" : "GET", body: body && JSON.stringify(body),
      headers: { Cookie: staff[who], Origin: origin, "X-RIO-Competition": week.competitionId, ...(body ? { "Content-Type": "application/json" } : {}) } });
    const text = await response.text();
    assert.equal(response.status, expected, `${path}: ${text}`);
    try { return JSON.parse(text); } catch { return text; }
  }
  const shortlist = () => call("admin", "/workflow/shortlist/1");
  const publicWeek = async () => (await (await fetch(`${admin}/api/event/winners?workflow=1`)).json()).weeks[0];
  const statusOf = async ({ publicId, whatsapp }) => {
    const response = await fetch(`${updates}/updates`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ publicId, whatsapp }) });
    assert.equal(response.status, 200);
    return (await response.json()).entries[0].status;
  };
  const score = ({ reference }, mark) => call("judge", `/workflow/entry/${reference}`, { action: "score", scale: revisedScale, comments: "", finalize: true, version: 0,
    marks: Object.fromEntries(revisedRubric.map(({ key }) => [key, mark])) });
  async function select(entryIds, automatic = false) {
    await call("admin", "/workflow/shortlist/1/select", { version: (await shortlist()).version, entryIds, automatic });
    return shortlist();
  }
  const publish = async (expected, code) => {
    const result = await call("admin", "/workflow/shortlist/1/publish", { version: (await shortlist()).version }, expected);
    if (code) assert.equal(result.code, code);
  };
  async function saveLimit(limit) {
    const settings = await call("admin", `/competitions/${week.competitionId}`);
    await call("admin", `/competitions/${week.competitionId}`, { ...settings, weeks: settings.weeks.map((item) => ({ ...item, limit })) });
  }

  await t.test("the Week 1 limit is whatever Competition Settings saved, in every API", async () => {
    for (const limit of [10, 8, 3]) {
      await saveLimit(limit);
      assert.equal((await shortlist()).limit, limit);
      assert.equal((await call("admin", "/workflow")).weeks[0].limit, limit);
      assert.equal((await publicWeek()).limit, limit);
    }
  });

  await t.test("one unscored entry keeps Publish blocked and says so", async () => {
    await score(people[0], 80);
    await score(people[1], 70);
    await score(people[2], 60);
    const ready = await shortlist();
    const state = await select(ready.recommended, true);
    assert.deepEqual([state.completed, state.pending, state.selected.length], [3, 1, 3]);
    assert.equal(state.canPublish, false);
    assert.deepEqual(state.publishBlockers, ["ENTRIES_PENDING"]);
    await publish(409, "SHORTLIST_NOT_READY");
    await call("admin", "/workflow/shortlist/1/select", { version: state.version, entryIds: [people[3].reference] }, 422);
    assert.equal((await publicWeek()).publishedAt, null);
    assert.equal(await statusOf(people[0]), "PENDING");
  });

  await t.test("a late score clears the saved selection, so the places must be filled again", async () => {
    await score(people[3], 90);
    const state = await shortlist();
    assert.deepEqual([state.selected, state.publishBlockers], [[], ["PLACES_UNFILLED"]]);
    await publish(409, "SHORTLIST_SELECTION_REQUIRED");
  });

  await t.test("lowering the limit below the saved selection is reported", async () => {
    await select((await shortlist()).recommended);
    await saveLimit(2);
    const state = await shortlist();
    assert.deepEqual([state.selectionIssue, state.publishBlockers], ["SHORTLIST_LIMIT_CHANGED", ["SELECTION_CHANGED"]]);
    await publish(409, "SHORTLIST_LIMIT_CHANGED");
    await saveLimit(3);
  });

  await t.test("unfilled places are reported", async () => {
    const state = await select([people[3].reference, people[0].reference]);
    assert.deepEqual(state.publishBlockers, ["PLACES_UNFILLED"]);
    await publish(409, "SHORTLIST_INCOMPLETE");
  });

  const { recommended } = await shortlist();
  assert.deepEqual(recommended, [people[3], people[0], people[1]].map(({ reference }) => reference));
  assert.deepEqual((await select(recommended, true)).publishBlockers, []);

  await t.test("the publication setting being off is reported", async () => {
    policy.publish = false;
    const state = await shortlist();
    assert.deepEqual([state.canPublish, state.publishBlockers], [false, ["PUBLICATION_DISABLED"]]);
    await publish(403);
    policy.publish = true;
  });

  await t.test("a future publication date is reported with its time", async () => {
    const later = new Date(Date.now() + 86_400_000);
    await owner.query("UPDATE competition_workflow_rounds SET publish_after=$1 WHERE round_id=$2", [later, week.roundId]);
    const state = await shortlist();
    assert.deepEqual([state.publishBlockers, state.publishFrom], [["DATE_NOT_REACHED"], later.toISOString()]);
    await publish(409, "SHORTLIST_NOT_READY");
    await owner.query("UPDATE competition_workflow_rounds SET publish_after=$1 WHERE round_id=$2", [new Date(Date.now() - 86_400_000), week.roundId]);
  });

  await t.test("publishing reaches the public page data and Participant Updates", async () => {
    const before = await shortlist();
    assert.deepEqual([before.canPublish, before.publishBlockers], [true, []]);
    await publish(200);
    const after = await shortlist();
    assert.deepEqual([after.state, after.published, after.publishBlockers], ["PUBLISHED", recommended, []]);
    const shown = await publicWeek();
    assert.ok(shown.publishedAt);
    assert.deepEqual(shown.entries.map(({ submissionId }) => submissionId), recommended);
    assert.deepEqual(Object.keys(shown.entries[0]).sort(), ["participantId", "submissionId"]);
    assert.deepEqual(await Promise.all(people.map(statusOf)), ["SHORTLISTED", "SHORTLISTED", "NOT_SHORTLISTED", "SHORTLISTED"]);
  });
});
