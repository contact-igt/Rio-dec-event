import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { resolveAdminDatabase, start } from "../src/admin-server.ts";

const sampleEd25519Pub = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl rio-gateway";
const samplePrivateKey = "-----BEGIN OPENSSH PRIVATE KEY-----\nTESTKEYDATA\n-----END OPENSSH PRIVATE KEY-----";
const sampleRdsHost = "rio-kolam-db.c1234567890.ap-southeast-2.rds.amazonaws.com";

test("resolveAdminDatabase routes official reader through SSH tunnel with RDS TLS servername", () => {
  const dir = mkdtempSync(join(tmpdir(), "rio-admin-tunnel-"));
  try {
    const caPath = join(dir, "ca.pem");
    const pwPath = join(dir, "admin-pw");
    execFileSync("openssl", [
      "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
      "-subj", `/CN=${sampleRdsHost}`, "-addext", `subjectAltName=DNS:${sampleRdsHost}`,
      "-addext", "basicConstraints=critical,CA:TRUE",
      "-keyout", join(dir, "tls.key"), "-out", caPath,
    ], { stdio: "pipe" });
    writeFileSync(pwPath, "admin-reader-secret\n", { mode: 0o600 });

    const db = resolveAdminDatabase({
      NODE_ENV: "production",
      RIO_RDS_STAGE: "official",
      RIO_ADMIN_DB_MODE: "sydney-live",
      RIO_RDS_REGION: "ap-southeast-2",
      RIO_RDS_DATABASE: "rio_kolam",
      RIO_RDS_HOST: sampleRdsHost,
      RIO_RDS_CA_FILE: caPath,
      RIO_ADMIN_DB_PASSWORD_FILE: pwPath,
      RIO_RDS_SSH_TUNNEL: "true",
    });

    assert.equal(db.host, "127.0.0.1");
    assert.equal(db.port, 15432);
    assert.equal(db.user, "rio_official_admin_reader");
    assert.equal(db.ssl.rejectUnauthorized, true);
    assert.equal(db.ssl.servername, sampleRdsHost);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("admin start initializes SSH tunnel first and closes it on startup failure", async () => {
  let started = false;
  let closed = false;
  const baseEnv = {
    NODE_ENV: "production",
    RIO_RDS_STAGE: "official",
    RIO_ADMIN_DB_MODE: "sydney-live",
    RIO_RDS_REGION: "ap-southeast-2",
    RIO_RDS_DATABASE: "rio_kolam",
    RIO_RDS_HOST: sampleRdsHost,
    RIO_CLIENT_WORKFLOW: "true",
    RIO_WEEKLY_SCORING: "true",
    RIO_REUSABLE_COMPETITION_ENABLED: "true",
    RIO_ENABLE_JUDGING: "true",
    RIO_RDS_SSH_TUNNEL: "true",
    RIO_SSH_HOST: "13.239.85.156",
    RIO_SSH_USER: "ubuntu",
    RIO_SSH_PRIVATE_KEY: samplePrivateKey,
    RIO_SSH_HOST_PUBLIC_KEY: sampleEd25519Pub,
  };

  await assert.rejects(() => start(baseEnv, async () => {
    started = true;
    return {
      close: async () => {
        closed = true;
      },
    };
  }));
  assert.equal(started, true);
  assert.equal(closed, true);

  await assert.rejects(() => start({ ...baseEnv, RIO_SSH_HOST: "" }, async () => {
    throw new Error("should not be called");
  }), /Invalid RDS SSH tunnel configuration/);
});
