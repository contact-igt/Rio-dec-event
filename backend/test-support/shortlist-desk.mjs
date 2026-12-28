import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import express from "express";
import { createAdminAccount } from "../src/admin-auth.ts";
import { createAdminApp } from "../src/admin-server.ts";
import { revisedRubric, revisedScale } from "../src/judging.ts";
import { participantResults } from "../src/participant-results.ts";
import { assignedJudge, closedWeek, officialDatabase, submittedEntry } from "./official-database.mjs";

const origin = "http://127.0.0.1:3001";

async function serve(t, app) {
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }));
  await once(server, "listening");
  return `http://127.0.0.1:${server.address().port}`;
}

// A closed revised week behind the real admin, judge and participant APIs, each using its official database role.
export async function shortlistDesk(t, pgBin, { limit, count }) {
  const { owner, connect } = await officialDatabase(t, pgBin);
  const week = await closedWeek(owner, { limit });
  const people = [];
  for (let n = 0; n < count; n++) people.push(await submittedEntry(owner, week, `RIO${420 + n}`, `+91900000${String(n).padStart(4, "0")}`));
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
  const shortlist = (round = 1) => call("admin", `/workflow/shortlist/${round}`);
  const publicWeek = async () => (await (await fetch(`${admin}/api/event/winners?workflow=1`)).json()).weeks[0];
  async function entriesOf({ publicId, whatsapp }) {
    const response = await fetch(`${updates}/updates`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ publicId, whatsapp }) });
    assert.equal(response.status, 200);
    return (await response.json()).entries;
  }
  const statusOf = async (person) => (await entriesOf(person))[0].status;
  const score = ({ reference }, mark, { finalize = true, version = 0, expected = 200 } = {}) => call("judge", `/workflow/entry/${reference}`,
    { action: "score", scale: revisedScale, comments: "", finalize, version, marks: Object.fromEntries(revisedRubric.map(({ key }) => [key, mark])) }, expected);
  async function select(entryIds, automatic = false, round = 1) {
    await call("admin", `/workflow/shortlist/${round}/select`, { version: (await shortlist(round)).version, entryIds, automatic });
    return shortlist(round);
  }
  const publish = async (expected, code, body = {}, round = 1) => {
    const result = await call("admin", `/workflow/shortlist/${round}/publish`, { version: (await shortlist(round)).version, ...body }, expected);
    if (code) assert.equal(result.code, code);
  };
  return { owner, week, judge, people, policy, account, adminPassword, admin, updates, call, shortlist, publicWeek, entriesOf, statusOf, score, select, publish };
}
