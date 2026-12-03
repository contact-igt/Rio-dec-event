import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { connect, createServer, rootCertificates } from "node:tls";
import { after, before, test } from "node:test";
import pg from "pg";
import { createApp } from "../src/app.ts";
import { resolveBackendConfiguration } from "../src/backend-config.ts";

const fixtureHost = "rio-kolam-db.synthetic.ap-southeast-2.rds.amazonaws.com";
let directory;
let environment;

before(() => {
  directory = mkdtempSync(join(tmpdir(), "rio-rds-config-test-"));
  const gitOpenSsl = join(process.env.ProgramFiles ?? "C:\\Program Files", "Git", "usr", "bin", "openssl.exe");
  const openssl = process.env.OPENSSL_BIN ?? (process.platform === "win32" && existsSync(gitOpenSsl) ? gitOpenSsl : "openssl");
  execFileSync(openssl, [
    "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
    "-subj", `/CN=${fixtureHost}`, "-addext", `subjectAltName=DNS:${fixtureHost}`,
    "-addext", "basicConstraints=critical,CA:TRUE",
    "-keyout", join(directory, "tls.key"), "-out", join(directory, "ca.pem"),
  ], { stdio: "pipe" });
  writeFileSync(join(directory, "runtime-password"), "synthetic test fixture \n", { mode: 0o600 });
  writeFileSync(join(directory, "invalid-ca"), "invalid PEM");
  writeFileSync(join(directory, "empty-credential"), "");
  environment = {
    NODE_ENV: "production",
    RIO_DATABASE_MODE: "rds",
    RIO_RDS_STAGE: "sydney-development",
    RIO_RDS_HOST: fixtureHost,
    RIO_RDS_CA_FILE: join(directory, "ca.pem"),
    RIO_RDS_RUNTIME_PASSWORD_FILE: join(directory, "runtime-password"),
  };
});

after(() => {
  if (!directory) return;
  for (const file of readdirSync(directory)) unlinkSync(join(directory, file));
  rmdirSync(directory);
});

test("Sydney RDS pins the effective PostgreSQL identity and requires TLS", () => {
  const config = resolveBackendConfiguration(environment);
  assert.equal(config.port, 4000);
  assert.equal(config.frontendOrigin, undefined);
  assert.equal(config.registrationEnabled, false);
  assert.equal(config.database.connectionString, undefined);
  const { connectionParameters: db } = new pg.Client(config.database);
  assert.equal(db.host, fixtureHost);
  assert.equal(db.port, 5432);
  assert.equal(db.user, "rio_runtime");
  assert.equal(db.database, "rio_kolam");
  assert.equal(db.options, "-c search_path=public");
  assert(db.password === "synthetic test fixture ");
  assert.equal(db.ssl.rejectUnauthorized, true);
  assert.equal(db.ssl.ca.length, 1);
});

test("RDS rejects ambiguous profiles and unsupported target addresses", () => {
  for (const host of [
    undefined, "127.0.0.1", "localhost", "other.example.invalid",
    fixtureHost.replace("rio-kolam-db", "another-instance"),
    fixtureHost.replace("ap-southeast-2", "ap-south-1"),
    `${fixtureHost}:5432`, `${fixtureHost}/rio_kolam`, `postgresql://${fixtureHost}`,
    `${fixtureHost}?sslmode=disable`, `${fixtureHost}\n`,
  ]) {
    assert.throws(() => resolveBackendConfiguration({ ...environment, RIO_RDS_HOST: host }));
  }
  for (const overrides of [
    { RIO_DATABASE_MODE: "unknown" }, { RIO_RDS_STAGE: "production" },
    { NODE_ENV: "development" }, { FRONTEND_ORIGIN: "https://example.invalid" },
  ]) {
    assert.throws(() => resolveBackendConfiguration({ ...environment, ...overrides }));
  }
});

test("RDS rejects URL, driver environment, and insecure TLS overrides", () => {
  for (const name of [
    "DATABASE_URL", "MIGRATION_DATABASE_URL", "PGHOST", "PGHOSTADDR", "PGPORT", "PGUSER",
    "PGDATABASE", "PGOPTIONS", "PGSERVICE", "PGSERVICEFILE", "PGREPLICATION", "PGPASSFILE",
    "PGPASSWORD", "PGSSLMODE", "PGSSLROOTCERT",
  ]) {
    assert.throws(() => resolveBackendConfiguration({ ...environment, [name]: "override" }));
  }
  assert.throws(() => resolveBackendConfiguration({ ...environment, NODE_TLS_REJECT_UNAUTHORIZED: "0" }));
});

test("RDS fails closed on missing, unreadable, malformed or empty credential inputs", () => {
  for (const path of [undefined, "relative-ca", directory, join(directory, "missing"), join(directory, "invalid-ca")]) {
    assert.throws(() => resolveBackendConfiguration({ ...environment, RIO_RDS_CA_FILE: path }));
  }
  for (const path of [undefined, "relative-secret", directory, join(directory, "missing"), join(directory, "empty-credential")]) {
    assert.throws(() => resolveBackendConfiguration({ ...environment, RIO_RDS_RUNTIME_PASSWORD_FILE: path }));
  }
});

test("TLS accepts the trusted certificate and rejects the wrong CA and hostname", async () => {
  const config = resolveBackendConfiguration(environment).database;
  const server = createServer({
    cert: readFileSync(join(directory, "ca.pem")),
    key: readFileSync(join(directory, "tls.key")),
  }, (socket) => socket.end());
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  function handshake(ca, servername) {
    return new Promise((resolve, reject) => {
      const socket = connect({ ...config.ssl, host: "127.0.0.1", port, ca, servername });
      socket.setTimeout(3000, () => socket.destroy(new Error("Fixture TLS timeout")));
      socket.once("error", reject);
      socket.once("secureConnect", () => {
        resolve(socket.authorized);
        socket.end();
      });
    });
  }
  try {
    assert.equal(await handshake(config.ssl.ca, config.host), true);
    await assert.rejects(handshake([rootCertificates[0]], config.host), {
      code: "DEPTH_ZERO_SELF_SIGNED_CERT",
    });
    await assert.rejects(handshake(config.ssl.ca, "wrong.example.invalid"), {
      code: "ERR_TLS_CERT_ALTNAME_INVALID",
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("registration stays gated in production and the local opt-in retains its database guard", () => {
  const flags = { ENABLE_LOCAL_REGISTRATION: "true", ENABLE_PRIVATE_RDS_REGISTRATION: "true" };
  assert.equal(resolveBackendConfiguration({}).registrationEnabled, false);
  assert.equal(resolveBackendConfiguration({ NODE_ENV: "production", ...flags }).registrationEnabled, false);
  assert.equal(resolveBackendConfiguration({ ...environment, ...flags }).registrationEnabled, false);
  assert.equal(resolveBackendConfiguration({ NODE_ENV: "development", ...flags }).registrationEnabled, true);
  assert.throws(() => resolveBackendConfiguration({
    NODE_ENV: "development", ...flags, DATABASE_URL: `postgresql://rio_runtime@${fixtureHost}/rio_kolam`,
  }));
});

test("RDS exposes health and readiness only, even when registration flags are set", async () => {
  const config = resolveBackendConfiguration({
    ...environment, ENABLE_LOCAL_REGISTRATION: "true", ENABLE_PRIVATE_RDS_REGISTRATION: "true",
  });
  let ready = true;
  const app = createApp(config.frontendOrigin, async () => {
    if (!ready) throw new Error("Synthetic connection error");
  }, config.registrationEnabled ? (() => assert.fail("Registration must remain disabled")) : undefined);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await fetch(base + "/api/health")).status, 200);
    assert.equal((await fetch(base + "/api/ready")).status, 200);
    ready = false;
    const response = await fetch(base + "/api/ready");
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { status: "unavailable" });
    assert.equal((await fetch(base + "/api/registrations", { method: "POST" })).status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
