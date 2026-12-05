import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHmac, randomBytes, scryptSync } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:net";
import { test } from "node:test";
import { setTimeout } from "node:timers/promises";

test("production standalone admin authenticates and serves only fictional workspace data", { timeout: 45_000 }, async (t) => {
  const reservation = createServer().listen(0, "127.0.0.1");
  await once(reservation, "listening");
  const { port } = reservation.address();
  await new Promise((resolve) => reservation.close(resolve));
  const email = "operator@example.invalid";
  const password = randomBytes(24).toString("base64url");
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 48 * 1024 * 1024 });
  const verifier = `${salt.toString("hex")}.${hash.toString("hex")}`;
  const key = randomBytes(32);
  const site = "https://admin.example.invalid";
  const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)], {
    cwd: new URL("..", import.meta.url), stdio: "ignore",
    env: {
      ...process.env, VERCEL: "1", VERCEL_ENV: "production", RIO_ADMIN_DEPLOYMENT: "demo", RIO_ADMIN_SITE_ORIGIN: site,
      RIO_ADMIN_DEMO_EMAIL: email, RIO_ADMIN_DEMO_PASSWORD_VERIFIER: verifier, RIO_ADMIN_DEMO_SESSION_KEY: key.toString("hex"),
      RIO_ADMIN_UPSTREAM_ORIGIN: undefined, RIO_ADMIN_PROXY_TOKEN: undefined,
    },
  });
  t.after(() => child.kill());
  const get = (path, cookie = "", options = {}) => fetch(`http://127.0.0.1:${port}${path}`, {
    redirect: "manual", headers: { Cookie: cookie }, ...options,
  });
  for (let attempt = 0; ; attempt++) {
    try { assert.equal((await get("/login")).status, 200); break; }
    catch (error) {
      if (attempt === 60 || child.exitCode !== null) throw error;
      await setTimeout(150);
    }
  }
  const api = (path, cookie, options) => get(`/api/admin${path}`, cookie, options);
  const login = (input, origin = site) => api("/auth/login", "", {
    method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify({ email, password: input }),
  });
  assert.equal((await get("/dashboard")).status, 307);
  assert.equal((await api("/dashboard")).status, 401);
  assert.equal((await login(password, "https://wrong.example.invalid")).status, 403);
  assert.equal((await login("invalid-fixture")).status, 401);
  assert.equal((await login("x".repeat(2048))).status, 413);
  const authenticated = await login(password);
  assert.equal(authenticated.status, 200);
  assert.deepEqual(await authenticated.json(), { email, role: "ADMIN" });
  const setCookie = authenticated.headers.get("set-cookie");
  assert.match(setCookie, /^__Host-rio_admin_demo=/);
  assert.match(setCookie, /Max-Age=1800; Path=\/; Secure; HttpOnly; SameSite=Strict/);
  const cookie = setCookie.split(";")[0];
  assert.equal((await get("/dashboard", cookie)).status, 200);
  const dashboard = await (await api("/dashboard", cookie)).json();
  assert.equal(dashboard.participants, 9);
  assert.equal(dashboard.submissions, 13);
  assert.equal(dashboard.currentRound, 2);
  assert.equal(dashboard.rounds[0].opensAt, "2026-12-15T18:30:00.000Z");
  assert.equal((await api("/participants?page=1&page=2", cookie)).status, 400);
  const people = await (await api("/participants?limit=8", cookie)).json();
  assert.equal(people.rows.length, 8);
  assert.equal(people.total, 9);
  const allPeople = await (await api("/participants?limit=30", cookie)).json();
  const endOfSampleDay = Date.parse("2026-12-06T00:00:00+05:30");
  for (const sample of allPeople.rows) {
    assert.match(sample.name, / \(Sample\)$/);
    assert.match(sample.publicId, /^RIO00[1-9]$/);
    assert.match(sample.whatsapp, /^\+91 XXXXX X\d{4}$/);
    assert.ok(Date.parse(sample.createdAt) < endOfSampleDay);
  }
  const phoneResults = await (await api(`/participants?q=${encodeURIComponent("+91 XXXXX X1201")}`, cookie)).json();
  assert.equal(phoneResults.total, 1);
  assert.equal(phoneResults.rows[0].name, "Asha (Sample)");
  const allEntries = await (await api("/submissions?limit=30", cookie)).json();
  assert.equal(allEntries.rows.length, dashboard.submissions);
  for (const entry of allEntries.rows) {
    const participant = allPeople.rows.find((sample) => sample.publicId === entry.participant.publicId);
    assert.ok(participant);
    assert.ok(Date.parse(entry.submittedAt) >= Date.parse(participant.createdAt));
    assert.ok(Date.parse(entry.submittedAt) < endOfSampleDay);
    assert.equal(entry.submissionId, `${participant.publicId}-W${entry.round.number}-0${entry.slot}`);
  }
  const results = await (await api("/participants?q=Asha", cookie)).json();
  assert.equal(results.total, 1);
  const person = await (await api(`/participants/${results.rows[0].publicId}`, cookie)).json();
  assert.equal(person.publicId, "RIO001");
  assert.equal((await (await api("/participants?q=rio001", cookie)).json()).total, 1);
  assert.equal((await (await api("/submissions?q=rio001", cookie)).json()).total, 3);
  assert.equal((await (await api("/submissions?q=rio001-w2-02", cookie)).json()).total, 1);
  assert.equal((await api("/auth/judge-login", "", { method: "POST", headers: { Origin: site, "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) })).status, 404);
  assert.equal(person.submissions.length, 3);
  assert.deepEqual(person.weeks[1], { week: 2, completed: 2, remaining: 0 });
  const gallery = await (await api("/submissions?round=2&sort=oldest", cookie)).json();
  assert.equal(gallery.total, 9);
  assert.ok(gallery.rows.every(({ round }) => round.number === 2));
  assert.ok(gallery.rows[0].submittedAt < gallery.rows.at(-1).submittedAt);
  const entryId = person.submissions[0].publicId;
  const entry = await (await api(`/submissions/${entryId}`, cookie)).json();
  assert.equal(entry.participant.publicId, person.publicId);
  for (const kind of ["MAIN", "VERIFICATION"]) {
    const path = `/submissions/${entryId}/images/${kind}`;
    assert.equal((await api(path)).status, 401);
    const image = await api(path, cookie);
    assert.equal(image.status, 302);
    const asset = image.headers.get("location");
    assert.match(asset, /^\/images\/[a-z-]+\.webp$/);
    assert.equal((await get(asset)).headers.get("content-type"), "image/webp");
  }
  const keyForSession = createHmac("sha256", key).update(JSON.stringify([site, email, verifier])).digest();
  const expired = `${Math.floor(Date.now() / 1000)}.${randomBytes(16).toString("hex")}`;
  const signature = createHmac("sha256", keyForSession).update(expired).digest("hex");
  assert.equal((await api("/dashboard", `__Host-rio_admin_demo=${expired}.${signature}`)).status, 401);
  assert.equal((await api("/dashboard", `${cookie.slice(0, -1)}${cookie.endsWith("a") ? "b" : "a"}`)).status, 401);
  const logout = await api("/auth/logout", cookie, { method: "POST", headers: { Origin: site } });
  assert.equal(logout.status, 204);
  assert.match(logout.headers.get("set-cookie"), /Max-Age=0/);
  for (let attempt = 0; attempt < 3; attempt++) assert.equal((await login("invalid-fixture")).status, 401);
  const throttled = await login(password);
  assert.equal(throttled.status, 429);
  assert.ok(Number(throttled.headers.get("retry-after")) > 0);
});
