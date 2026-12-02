import assert from "node:assert/strict";
import test from "node:test";
import pg from "pg";
import { localRegistrationConnectionString } from "../src/local-registration-db.ts";

const localUrl = "postgresql://rio_runtime@localhost/rio_kolam";
const invalidConfiguration = { message: "Invalid local registration database configuration" };

test("accepts documented localhost URL and preserves encoded credentials and public schema", () => {
  const input = new URL(localUrl);
  const password = ["synthetic", ":@/?#% value"].join("");
  input.password = encodeURIComponent(password);
  input.searchParams.set("schema", "public");
  input.searchParams.set("sslmode", "disable");

  const connectionString = localRegistrationConnectionString(input.href, {});
  const { connectionParameters } = new pg.Client({ connectionString });
  assert.equal(connectionParameters.host, "127.0.0.1");
  assert.equal(connectionParameters.port, 5432);
  assert.equal(connectionParameters.user, "rio_runtime");
  assert.equal(connectionParameters.database, "rio_kolam");
  assert(connectionParameters.password === password);
  assert.equal(connectionParameters.ssl, false);
  assert.equal(new URL(connectionString).searchParams.get("schema"), "public");
});

test("preserves explicit IPv4 and IPv6 loopback addresses and custom ports", () => {
  for (const host of ["127.0.0.1", "[::1]"]) {
    const connectionString = localRegistrationConnectionString(
      `postgres://rio_runtime@${host}:5544/rio_kolam`, {},
    );
    const { connectionParameters } = new pg.Client({ connectionString });
    assert.equal(connectionParameters.host, host === "[::1]" ? "::1" : host);
    assert.equal(connectionParameters.port, 5544);
  }
});

test("rejects unauthorized protocol, host, user, database and port", () => {
  for (const input of [
    "https://rio_runtime@localhost/rio_kolam",
    "postgresql://rio_runtime@db.example.invalid/rio_kolam",
    "postgresql://rio_runtime@127.0.0.2/rio_kolam",
    "postgresql://rio_migrator@localhost/rio_kolam",
    "postgresql://localhost/rio_kolam",
    "postgresql://rio_runtime@localhost/elsewhere",
    "postgresql://rio_runtime@localhost:0/rio_kolam",
  ]) {
    assert.throws(() => localRegistrationConnectionString(input, {}), invalidConfiguration);
  }
});

test("rejects conflicting, encoded, case-varied and duplicated URL options", () => {
  for (const query of [
    "host=db.example.invalid", "%68ost=db.example.invalid", "HOST=db.example.invalid",
    "hostaddr=192.0.2.1", "port=6543", "user=rio_migrator", "database=other",
    "dbname=other", "service=other", "servicefile=other",
    "options=-c%20role%3Drio_migrator", "schema=other", "schema=public&schema=public",
  ]) {
    assert.throws(() => localRegistrationConnectionString(`${localUrl}?${query}`, {}), invalidConfiguration);
  }
});

test("pins the effective pg target and session options despite process environment defaults", () => {
  const overrides = {
    PGHOST: "db.example.invalid",
    PGPORT: "6543",
    PGUSER: "rio_migrator",
    PGDATABASE: "elsewhere",
    PGOPTIONS: "-c role=rio_migrator",
  };
  const original = Object.fromEntries(Object.keys(overrides).map((key) => [key, process.env[key]]));
  try {
    Object.assign(process.env, overrides);
    const connectionString = localRegistrationConnectionString(localUrl);
    const { connectionParameters } = new pg.Client({ connectionString });
    assert.equal(connectionParameters.host, "127.0.0.1");
    assert.equal(connectionParameters.port, 5432);
    assert.equal(connectionParameters.user, "rio_runtime");
    assert.equal(connectionParameters.database, "rio_kolam");
    assert.equal(connectionParameters.options, "-c search_path=public");
  } finally {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("fails closed for alternate routing and replication environment variables", () => {
  for (const option of ["PGHOSTADDR", "PGSERVICE", "PGSERVICEFILE", "PGREPLICATION"]) {
    assert.throws(() => localRegistrationConnectionString(localUrl, { [option]: "override" }), invalidConfiguration);
  }
});
