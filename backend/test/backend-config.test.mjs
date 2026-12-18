import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { connect, createServer, rootCertificates } from "node:tls";
import { after, before, test } from "node:test";
import pg from "pg";
import { createApp } from "../src/app.ts";
import { resolveBackendConfiguration, sydneyRdsDatabase } from "../src/backend-config.ts";
import { resolvePrivateRegistrationConfiguration } from "../src/private-registration-server.ts";
import { resolveAdminDatabase, resolveAdminWebConfiguration } from "../src/admin-server.ts";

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

test("client demo RDS uses only dedicated roles and an explicit regional AWS target", () => {
  const demo = {
    ...environment, RIO_RDS_STAGE: "client-demo", RIO_RDS_REGION: "ap-south-1", RIO_RDS_DATABASE: "demo_kolam",
    RIO_RDS_HOST: "demo-instance.synthetic.ap-south-1.rds.amazonaws.com",
    RIO_RDS_RUNTIME_PASSWORD_FILE: undefined, RIO_PRIVATE_PHOTO_RDS_PASSWORD_FILE: environment.RIO_RDS_RUNTIME_PASSWORD_FILE,
  };
  const database = sydneyRdsDatabase(demo, "rio_demo_photo_writer");
  assert.equal(database.database, "demo_kolam");
  assert.equal(database.ssl.rejectUnauthorized, true);
  assert.throws(() => resolveBackendConfiguration(demo));
  assert.throws(() => sydneyRdsDatabase({ ...demo, RIO_RDS_REGION: "ap-southeast-2" }, "rio_demo_photo_writer"));
  assert.throws(() => sydneyRdsDatabase({ ...demo, PGHOST: "127.0.0.1" }, "rio_demo_photo_writer"));
  assert.throws(() => sydneyRdsDatabase({ ...demo, RIO_RDS_HOST: "a.b.ap-south-1.rds.amazonaws.com.example.test" }, "rio_demo_photo_writer"));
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

test("live Sydney admin pins a separate reader and requires HTTPS gateway credentials", () => {
  const tokenPath = join(directory, "admin-proxy-fixture");
  const token = randomBytes(32).toString("hex");
  writeFileSync(tokenPath, token + "\n");
  const live = {
    ...environment,
    RIO_ADMIN_DB_MODE: "sydney-live",
    RIO_ADMIN_DB_PASSWORD_FILE: environment.RIO_RDS_RUNTIME_PASSWORD_FILE,
    RIO_ADMIN_ORIGIN: "https://admin.example.test",
    RIO_ADMIN_PROXY_TOKEN_FILE: tokenPath,
    RIO_ADMIN_BUCKET_OWNER: "123456789012",
    RIO_ADMIN_S3_ROLE_ARN: "arn:aws:iam::123456789012:role/rio-kolam-admin-image-reader",
  };
  const normalized = resolveAdminDatabase(live);
  assert.equal(normalized.user, "rio_admin_live_reader");
  assert.equal(normalized.ssl.rejectUnauthorized, true);
  assert.match(normalized.options, /default_transaction_read_only=on/);
  assert.deepEqual(resolveAdminWebConfiguration(live), { origin: live.RIO_ADMIN_ORIGIN, token, imageRole: live.RIO_ADMIN_S3_ROLE_ARN });
  for (const override of [
    { RIO_ADMIN_ORIGIN: "http://127.0.0.1:3001" }, { RIO_ADMIN_ORIGIN: "https://127.0.0.1" },
    { RIO_ADMIN_PROXY_TOKEN_FILE: undefined }, { RIO_ADMIN_S3_ROLE_ARN: undefined },
    { RIO_ADMIN_PROXY_TOKEN_FILE: join(directory, "empty-credential") },
  ]) assert.throws(() => resolveAdminWebConfiguration({ ...live, ...override }));
  assert.throws(() => resolveAdminDatabase({ ...live, PGUSER: "rio_runtime" }));
});

test("private registration requires a dedicated loopback profile and independent credentials", (t) => {
  const deadline = "2028-03-01T00:00:00Z";
  const expiresAt = Date.parse(deadline);
  const clock = t.mock.method(Date, "now", () => expiresAt - 1);
  const tokenPath = join(directory, "operator-token");
  const fixturesPath = join(directory, "fictional-fixtures");
  writeFileSync(tokenPath, randomBytes(32).toString("base64url"));
  writeFileSync(fixturesPath, "+12025550100\n+12025550101\n");
  const configuration = {
    ...environment,
    PORT: "4001",
    ENABLE_PRIVATE_RDS_REGISTRATION: "true",
    RIO_RDS_RUNTIME_PASSWORD_FILE: undefined,
    RIO_PRIVATE_RDS_PASSWORD_FILE: environment.RIO_RDS_RUNTIME_PASSWORD_FILE,
    RIO_PRIVATE_REGISTRATION_TOKEN_FILE: tokenPath,
    RIO_PRIVATE_REGISTRATION_EXPIRES_AT: deadline,
    RIO_PRIVATE_REGISTRATION_FIXTURES_FILE: fixturesPath,
  };
  const privateConfig = resolvePrivateRegistrationConfiguration(configuration);
  assert.equal(privateConfig.host, "127.0.0.1");
  assert.equal(privateConfig.port, 4001);
  assert.equal(privateConfig.expiresAt, expiresAt);
  const { connectionParameters } = new pg.Client(privateConfig.database);
  assert.equal(connectionParameters.host, fixtureHost);
  assert.equal(connectionParameters.user, "rio_private_registration_test");
  assert.equal(connectionParameters.database, "rio_kolam");
  assert.equal(connectionParameters.port, 5432);
  assert.equal(connectionParameters.ssl.rejectUnauthorized, true);
  assert.equal(privateConfig.fixtures.size, 2);
  assert.equal(privateConfig.uploads, undefined);

  const uploadConfiguration = {
    ...configuration,
    RIO_PRIVATE_RDS_PASSWORD_FILE: undefined,
    ENABLE_PRIVATE_S3_UPLOADS: "true",
    RIO_PRIVATE_PHOTO_ROUND_ID: "c78b4999-5f70-43cf-abac-0f40e1a85099",
    RIO_PRIVATE_PHOTO_BUCKET_OWNER: "000000000000",
    RIO_PRIVATE_PHOTO_RDS_PASSWORD_FILE: environment.RIO_RDS_RUNTIME_PASSWORD_FILE,
  };
  const upload = resolvePrivateRegistrationConfiguration(uploadConfiguration);
  assert.equal(upload.database.user, "rio_private_photo_test");
  assert.equal(upload.database.ssl.rejectUnauthorized, true);
  assert.equal(upload.uploads.roundId, uploadConfiguration.RIO_PRIVATE_PHOTO_ROUND_ID);
  const manual = {
    ...uploadConfiguration,
    RIO_PRIVATE_DEMO_DYNAMIC_ROUNDS: "true",
    RIO_PRIVATE_DEMO_FLEXIBLE_SYNTHETIC: "true",
    RIO_PRIVATE_DEMO_MANUAL_LIFECYCLE: "true",
    RIO_PRIVATE_DEMO_ROUND_IDS: "c78b4999-5f70-43cf-abac-0f40e1a85099,aa72479c-ed1c-4a7a-b319-d1728740fab5,390eeb39-2186-432c-be41-291f48b66cf0",
    RIO_PRIVATE_PHOTO_ROUND_ID: undefined,
    RIO_PRIVATE_REGISTRATION_EXPIRES_AT: undefined,
  };
  assert.equal(resolvePrivateRegistrationConfiguration(manual).expiresAt, Infinity);
  assert.equal(resolvePrivateRegistrationConfiguration(manual).demoRoundIds.length, 3);
  assert.equal(resolvePrivateRegistrationConfiguration(manual).indianMobiles, false);
  assert.equal(resolvePrivateRegistrationConfiguration({ ...manual, RIO_PRIVATE_DEMO_INDIAN_MOBILES: "true" }).indianMobiles, true);
  assert.throws(() => resolvePrivateRegistrationConfiguration({ ...uploadConfiguration, RIO_PRIVATE_DEMO_INDIAN_MOBILES: "true" }));
  for (const overrides of [
    { RIO_PRIVATE_DEMO_MANUAL_LIFECYCLE: undefined }, { RIO_PRIVATE_DEMO_MANUAL_LIFECYCLE: "TRUE" },
    { RIO_PRIVATE_DEMO_DYNAMIC_ROUNDS: "false" }, { RIO_PRIVATE_DEMO_FLEXIBLE_SYNTHETIC: "false" },
    { RIO_PRIVATE_DEMO_ROUND_IDS: manual.RIO_PRIVATE_DEMO_ROUND_IDS.split(",")[0] },
    { RIO_PRIVATE_REGISTRATION_EXPIRES_AT: deadline }, { RIO_PRIVATE_PHOTO_ROUND_ID: upload.uploads.roundId },
  ]) assert.throws(() => resolvePrivateRegistrationConfiguration({ ...manual, ...overrides }));
  for (const overrides of [
    { ENABLE_PRIVATE_S3_UPLOADS: "TRUE" }, { RIO_PRIVATE_PHOTO_ROUND_ID: "invalid" },
    { RIO_PRIVATE_PHOTO_BUCKET_OWNER: undefined }, { RIO_PRIVATE_PHOTO_RDS_PASSWORD_FILE: undefined },
    { RIO_PRIVATE_RDS_PASSWORD_FILE: environment.RIO_RDS_RUNTIME_PASSWORD_FILE },
  ]) assert.throws(() => resolvePrivateRegistrationConfiguration({ ...uploadConfiguration, ...overrides }));

  for (const overrides of [
    { ENABLE_PRIVATE_RDS_REGISTRATION: undefined }, { PORT: "4000" },
    { ENABLE_LOCAL_REGISTRATION: "true" }, { RIO_DATABASE_MODE: "local" },
    { RIO_RDS_RUNTIME_PASSWORD_FILE: environment.RIO_RDS_RUNTIME_PASSWORD_FILE },
    { RIO_RDS_HOST: "127.0.0.1" }, { PGHOSTADDR: "127.0.0.1" }, { PGUSER: "rio_runtime" },
    { NODE_TLS_REJECT_UNAUTHORIZED: "0" }, { RIO_RDS_CA_FILE: join(directory, "invalid-ca") },
    { RIO_PRIVATE_RDS_PASSWORD_FILE: undefined }, { RIO_PRIVATE_REGISTRATION_FIXTURES_FILE: undefined },
    { RIO_PRIVATE_REGISTRATION_TOKEN_FILE: join(directory, "empty-credential") },
  ]) assert.throws(() => resolvePrivateRegistrationConfiguration({ ...configuration, ...overrides }));

  for (const invalidDeadline of [
    undefined, "", "1803859200", "2028-03-01", "2028-03-01T00:00:00",
    "2028-03-01T00:00:00+00:00", "2028-03-01T00:00:00Z\n",
    "2028-02-30T00:00:00Z", "2028-03-01T24:00:00Z", "2028-02-29T23:59:59Z",
  ]) {
    assert.throws(() => resolvePrivateRegistrationConfiguration({
      ...configuration, RIO_PRIVATE_REGISTRATION_EXPIRES_AT: invalidDeadline,
    }), /Invalid private registration deadline/);
  }
  clock.mock.mockImplementation(() => expiresAt);
  assert.throws(() => resolvePrivateRegistrationConfiguration(configuration), /Invalid private registration deadline/);
  clock.mock.mockImplementation(() => expiresAt + 1000);
  assert.throws(() => resolvePrivateRegistrationConfiguration(configuration), /Invalid private registration deadline/);
  clock.mock.mockImplementation(() => expiresAt - 1);
  writeFileSync(fixturesPath, "+12025550200\n");
  assert.throws(() => resolvePrivateRegistrationConfiguration(configuration));
  assert.equal(resolveBackendConfiguration({ ...environment, ENABLE_PRIVATE_RDS_REGISTRATION: "true" }).registrationEnabled, false);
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
    ENABLE_PRIVATE_S3_UPLOADS: "true",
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
    assert.equal((await fetch(base + "/api/private-photo-submissions", { method: "POST" })).status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("official profiles pin distinct database roles and reject any demo deadline or database", () => {
  const official = { ...environment,RIO_RDS_STAGE:"official",RIO_RDS_REGION:"ap-southeast-2",RIO_RDS_DATABASE:"rio_kolam",
    RIO_ADMIN_DB_MODE:"sydney-live",RIO_ADMIN_DB_PASSWORD_FILE:environment.RIO_RDS_RUNTIME_PASSWORD_FILE };
  const admin = resolveAdminDatabase(official);
  assert.equal(admin.user,"rio_official_admin_reader");
  assert.equal(admin.database,"rio_kolam");
  assert.equal(admin.ssl.rejectUnauthorized,true);
  assert.throws(() => sydneyRdsDatabase(official,"rio_demo_photo_writer"));
  assert.throws(() => sydneyRdsDatabase(environment,"rio_official_admin_reader"));
  assert.throws(() => resolveAdminDatabase({ ...official,RIO_PASSWORDLESS_DEMO_UNTIL:"2026-12-11T16:30:00Z" }));
  assert.throws(() => resolveAdminDatabase({ ...official,RIO_RDS_DATABASE:"rio_kolam_client_demo" }));
});
