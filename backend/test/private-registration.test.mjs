import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, sep } from "node:path";
import { test } from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import { createApp } from "../src/app.ts";
import { PrismaClient } from "../src/generated/prisma/client.ts";
import { createPrivateRegistrationApp } from "../src/private-registration-server.ts";

const token = randomBytes(32).toString("base64url");
const fixture = {
  fullName: "RIO Synthetic Participant",
  relation: "RIO Synthetic Relation",
  age: 30,
  whatsapp: "+12025550100",
  locality: "RIO Test Locality",
  address: "RIO Test Address",
  accepted: true,
  eligible: true,
};
const fixtures = new Set([fixture.whatsapp, "+12025550101"]);
const access = { token, fixtures, expiresAt: Date.now() + 60_000 };

async function listen(t, app) {
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  await once(server, "listening");
  return `http://127.0.0.1:${server.address().port}`;
}

function register(base, body = fixture, headers = {}) {
  return fetch(`${base}/api/registrations`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, origin: "http://127.0.0.1:4401",
      "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

test("private registration authenticates before parsing and rejects non-fixture data before persistence", async (t) => {
  let writes = 0;
  const base = await listen(t, createPrivateRegistrationApp({
    async create() { writes++; return { publicId: "test-reference" }; },
  }, access));
  for (const headers of [{ authorization: "" }, { authorization: `Bearer ${randomBytes(32).toString("base64url")}` }]) {
    const response = await register(base, "{malformed", headers);
    assert.equal(response.status, 401);
    assert.equal(response.headers.get("cache-control"), "no-store");
  }
  assert.equal((await register(base, "{malformed", { origin: "http://127.0.0.1:3000" })).status, 403);
  assert.equal((await register(base, "{malformed")).status, 400);
  assert.equal((await register(base, { ...fixture, address: "x".repeat(9000) })).status, 413);
  assert.equal((await register(base, fixture, { "content-type": "text/plain" })).status, 415);
  for (const field of Object.keys(fixture)) {
    const response = await register(base, { ...fixture, [field]: undefined });
    assert.equal(response.status, 422);
    assert.ok((await response.json()).fields[field]);
  }
  for (const overrides of [
    { whatsapp: "+12025550199" }, { fullName: "Unapproved value" },
    { email: "other@example.com" }, { locality: "Unapproved value" },
  ]) {
    const response = await register(base, { ...fixture, ...overrides });
    assert.equal(response.status, 422);
    assert.equal((await response.json()).code, "SYNTHETIC_FIXTURE_REQUIRED");
  }
  assert.equal(writes, 0);
  const success = await register(base, fixture);
  assert.equal(success.status, 201);
  assert.equal(success.headers.get("access-control-allow-origin"), null);
  assert.equal(writes, 1);
});

test("operator access ends at the absolute deadline even if the request body completes later", async (t) => {
  let writes = 0;
  let now = access.expiresAt - 1;
  let crossDeadlineAfterFirstCheck = false;
  const base = await listen(t, createPrivateRegistrationApp({
    async create() { writes++; return { publicId: "test-reference" }; },
  }, access, () => {
    const time = now;
    if (crossDeadlineAfterFirstCheck) now = access.expiresAt;
    return time;
  }));
  assert.equal((await register(base)).status, 201);
  assert.equal(writes, 1);

  crossDeadlineAfterFirstCheck = true;
  assert.equal((await register(base)).status, 401);
  crossDeadlineAfterFirstCheck = false;
  const atDeadline = await register(base, "{malformed");
  assert.equal(atDeadline.status, 401);
  assert.deepEqual(await atDeadline.json(), { code: "UNAUTHORIZED" });
  now = access.expiresAt + 1000;
  assert.equal((await register(base)).status, 401);
  assert.equal(writes, 1);
});

test("health-only app exposes no private route and the private entry point exposes no health routes", async (t) => {
  const health = await listen(t, createApp(undefined, async () => {}));
  const privateBase = await listen(t, createPrivateRegistrationApp({}, access));
  assert.equal((await register(health)).status, 404);
  assert.deepEqual(await (await fetch(`${health}/api/health`)).json(), { status: "ok" });
  assert.deepEqual(await (await fetch(`${health}/api/ready`)).json(), { status: "ready" });
  for (const path of ["/api/health", "/api/ready"]) {
    assert.equal((await fetch(privateBase + path)).status, 404);
  }
});

const pgBin = process.env.RIO_PRIVATE_TEST_PG_BIN;
test("private registration succeeds and deduplicates with only the required PostgreSQL column grants", {
  skip: pgBin ? false : "Set RIO_PRIVATE_TEST_PG_BIN to the local PostgreSQL 17 bin directory",
  timeout: 60_000,
}, async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "rio-private-registration-"));
  const data = join(directory, "data");
  const passwordFile = join(directory, "bootstrap-password");
  const password = randomBytes(32).toString("hex");
  const role = "rio_private_registration_test";
  const executable = (name) => join(pgBin, process.platform === "win32" ? `${name}.exe` : name);
  const run = (name, args, stdio = "pipe") => execFileSync(executable(name), args, { stdio, timeout: 35_000 });
  let started = false;
  let admin;
  let prisma;
  t.after(async () => {
    try {
      await prisma?.$disconnect();
      await admin?.end();
    } finally {
      if (started) run("pg_ctl", ["-D", data, "-m", "fast", "-w", "stop"]);
      assert.equal(dirname(directory), tmpdir());
      assert.ok(directory.includes(`${sep}rio-private-registration-`));
      await rm(directory, { force: true, recursive: true });
    }
  });
  const reservation = createServer().listen(0, "127.0.0.1");
  await once(reservation, "listening");
  const { port } = reservation.address();
  await new Promise((resolve) => reservation.close(resolve));
  await writeFile(passwordFile, password, { mode: 0o600 });
  run("initdb", ["-D", data, "-U", "rio_test_owner", "-A", "scram-sha-256", "--pwfile", passwordFile, "--no-locale"]);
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
  const target = { host: "127.0.0.1", port, database: "postgres", password,
    ssl: false, options: "-c search_path=public" };
  admin = new pg.Client({ ...target, user: "rio_test_owner" });
  await admin.connect();
  await admin.query(await readFile(new URL("../prisma/migrations/20261202000000_initial_core/migration.sql", import.meta.url), "utf8"));
  await admin.query(`
    CREATE ROLE ${role} LOGIN PASSWORD '${password}';
    GRANT CONNECT ON DATABASE postgres TO ${role};
    GRANT USAGE ON SCHEMA public TO ${role};
    GRANT INSERT (id, public_id, whatsapp, name, relation_name, age, email, locality, address, consent_at, created_at, updated_at)
      ON public.participants TO ${role};
    GRANT SELECT (public_id, id, whatsapp) ON public.participants TO ${role};
  `);
  const queryTexts = [];
  prisma = new PrismaClient({ adapter: new PrismaPg({ ...target, user: role, max: 2 }),
    log: [{ level: "query", emit: "event" }] });
  prisma.$on("query", ({ query }) => queryTexts.push(query));
  const base = await listen(t, createPrivateRegistrationApp(prisma.participant, access));
  const created = await register(base);
  assert.equal(created.status, 201, queryTexts.join("\n"));
  const { publicId } = await created.json();
  assert.match(publicId, /^RIO-[\da-f-]{36}$/);
  const duplicate = await register(base, { ...fixture, whatsapp: "+1 (202) 555-0100" });
  assert.equal(duplicate.status, 409, queryTexts.join("\n"));
  assert.equal((await duplicate.json()).code, "ALREADY_REGISTERED");
  const racing = await Promise.all([
    register(base, { ...fixture, whatsapp: "+12025550101" }),
    register(base, { ...fixture, whatsapp: "+1 202 555 0101" }),
  ]);
  assert.deepEqual(racing.map(({ status }) => status).sort(), [201, 409]);
  const invalid = await register(base, { ...fixture, age: 17, email: "bad-email" });
  assert.equal(invalid.status, 422);
  assert.deepEqual(Object.keys((await invalid.json()).fields).sort(), ["age", "email"]);
  const result = await admin.query(`SELECT public_id, whatsapp, email IS NULL AS email_omitted,
    consent_at IS NOT NULL AS consent_saved FROM public.participants ORDER BY whatsapp`);
  assert.equal(result.rowCount, 2);
  assert.deepEqual(result.rows[0], { public_id: publicId, whatsapp: fixture.whatsapp, email_omitted: true, consent_saved: true });
  assert.match(queryTexts.find((query) => query.startsWith("INSERT")),
    /\("id","public_id","whatsapp","name","relation_name","age","email","locality","address","consent_at","created_at","updated_at"\).*RETURNING "public"\."participants"\."id", "public"\."participants"\."public_id"/);
  assert.match(queryTexts.find((query) => query.startsWith("SELECT") && query.includes('"whatsapp"')), /SELECT "public"\."participants"\."id"/);

  await prisma.$disconnect();
  prisma = undefined;
  const restricted = new pg.Client({ ...target, user: role });
  await restricted.connect();
  try {
    for (const sql of [
      "SELECT name FROM public.participants", "SELECT id FROM public.rounds",
      "UPDATE public.participants SET age = 30 WHERE false",
      "DELETE FROM public.participants WHERE false",
      "CREATE TABLE public.unexpected (id integer)",
    ]) {
      await assert.rejects(restricted.query(sql), { code: "42501" });
    }
  } finally {
    await restricted.end();
  }
});
