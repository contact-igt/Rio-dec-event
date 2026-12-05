import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import { createAdminAccount } from "../src/admin-auth.ts";
import { adminReadOnlyOptions, createAdminApp } from "../src/admin-server.ts";
import { PrismaClient } from "../src/generated/prisma/client.ts";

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
  const app = createAdminApp({ db: reader, judging: writer, account, origin, signImage: async ({ kind }) => `https://fixture.example.invalid/${kind}` });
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
  const judgeTwo = await login(second.email, password, true);
  assert.equal((await call("/dashboard", judgeOne)).status, 403);
  assert.equal((await call("/judges", judgeOne, first)).status, 403);
  assert.equal((await call("/judging/weeks/1", judgeOne)).status, 403);
  assert.equal((await call("/submissions/RIO001-W1-01", judgeOne)).status, 404);
  await ok("/judging/weeks/1", admin, { judgeIds: [one.id, two.id] }, 204);
  await ok("/judging/weeks/2", admin, { judgeIds: [one.id] }, 204);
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
  const marks85 = { creativity: 20, precision: 20, symmetry: 17, skill: 14, appeal: 14 };
  const marks95 = { creativity: 24, precision: 24, symmetry: 19, skill: 14, appeal: 14 };
  const save = (marks, version = 0, finalize = true) => ({ marks, comments: "Fictional review", version, finalize });
  assert.equal((await call(entry, admin, save(marks85))).status, 403);
  assert.equal((await call(entry, judgeOne, save(marks85), "https://wrong.example.invalid")).status, 403);
  assert.equal((await call(entry, judgeOne, save({ ...marks85, appeal: 16 }))).status, 422);
  const attempts = await Promise.all([call(entry, judgeOne, save(marks85, 0, false)), call(entry, judgeOne, save(marks85, 0, false))]);
  assert.deepEqual(attempts.map(({ status }) => status).sort(), [200, 409]);
  assert.equal((await call("/judging/weeks/1", admin, { judgeIds: [one.id] })).status, 409);
  const independent = await ok(entry, judgeTwo);
  assert.deepEqual(Object.keys(independent).sort(), ["mine", "rubric"]);
  assert.equal(independent.mine, null);
  assert.equal((await ok(entry, judgeOne, save(marks85, 1))).total, 85);
  const provisional = (await ok(entry, admin)).summary;
  assert.deepEqual(provisional, { required: 2, completed: 1, pending: 1, average: 85, status: "PROVISIONAL" });
  assert.equal((await ok(entry, judgeTwo, save(marks95))).total, 95);
  assert.deepEqual((await ok(entry, admin)).summary, { required: 2, completed: 2, pending: 0, average: 90, status: "FINAL" });
  assert.equal((await call(entry, judgeOne, save(marks95, 2))).status, 409);
  assert.equal((await ok("/submissions?review=reviewed", judgeOne)).total, 1);

  const entryTwo = "/judging/entries/RIO001-W1-02";
  const full = { creativity: 25, precision: 25, symmetry: 20, skill: 15, appeal: 15 };
  await ok(entryTwo, judgeOne, save(full));
  await ok(entryTwo, judgeTwo, save(marks95));
  await ok("/judging/entries/RIO001-W2-01", judgeOne, save(marks85));
  const week = await ok("/judging/weeks/1", admin);
  const related = week.rows.filter(({ participantId }) => participantId === "RIO001");
  assert.equal(related.length, 2);
  assert.equal(related.find(({ highest }) => highest).submissionId, "RIO001-W1-02");
  const otherWeek = await ok("/judging/weeks/2", admin);
  assert.equal(otherWeek.rows.find(({ highest }) => highest).average, 85);
  assert.equal(Number((await owner.query("SELECT count(*) FROM public.judge_score_revisions")).rows[0].count), 6);

  await ok(`/judges/${two.id}`, admin, { action: "status", active: false });
  assert.equal((await call("/auth/me", judgeTwo)).status, 401);
  assert.equal((await call("/auth/judge-login", "", { email: second.email, password })).status, 401);
  assert.equal((await ok(entry, admin)).summary.average, 90);
  await ok(`/judges/${two.id}`, admin, { action: "status", active: true });
  const previous = await login(second.email, password, true);
  const replacement = randomBytes(24).toString("hex");
  await ok(`/judges/${two.id}`, admin, { action: "password", password: replacement, confirmPassword: replacement });
  assert.equal((await call("/auth/me", previous)).status, 401);
  await login(second.email, replacement, true);

  const conn = new pg.Client({ ...target, user: role });
  await conn.connect();
  try {
    await assert.rejects(conn.query("SELECT whatsapp FROM public.participants"), { code: "42501" });
    await assert.rejects(conn.query("UPDATE public.judge_scores SET total = 1 WHERE finalized_at IS NOT NULL"), { code: "23514" });
    await assert.rejects(conn.query("UPDATE public.judge_score_revisions SET total = 1"), { code: "42501" });
  } finally { await conn.end(); }
}
