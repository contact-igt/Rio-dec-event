import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { sydneyRdsDatabase } from "../src/backend-config.ts";
import {
  buildSshArgs,
  createTunnelFiles,
  resolveRdsSshTunnelConfig,
  waitForLocalPort,
} from "../src/rds-ssh-tunnel.ts";

const sampleEd25519Pub = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl rio-gateway";
const samplePrivateKey = "-----BEGIN OPENSSH PRIVATE KEY-----\nTESTKEYDATA\n-----END OPENSSH PRIVATE KEY-----";
const sampleRdsHost = "rio-kolam-db.c1234567890.ap-southeast-2.rds.amazonaws.com";

test("resolveRdsSshTunnelConfig validates gateway, ED25519 host key, and private key", () => {
  const valid = {
    RIO_SSH_HOST: "13.239.85.156",
    RIO_SSH_USER: "ubuntu",
    RIO_SSH_PRIVATE_KEY: samplePrivateKey.replace(/\n/g, "\\n"),
    RIO_SSH_HOST_PUBLIC_KEY: sampleEd25519Pub,
    RIO_RDS_HOST: sampleRdsHost,
  };
  const resolved = resolveRdsSshTunnelConfig(valid);
  assert.equal(resolved.sshHost, "13.239.85.156");
  assert.equal(resolved.sshUser, "ubuntu");
  assert.equal(resolved.localPort, 15432);
  assert.equal(resolved.remotePort, 5432);
  assert.ok(resolved.privateKey.endsWith("\n"));

  for (const bad of [
    { RIO_SSH_HOST: "" },
    { RIO_SSH_HOST: "-oProxyCommand=bad" },
    { RIO_SSH_USER: "root;id" },
    { RIO_SSH_PRIVATE_KEY: "not-a-key" },
    { RIO_SSH_HOST_PUBLIC_KEY: "ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABAQ==" },
    { RIO_RDS_TUNNEL_PORT: "0" },
  ]) {
    assert.throws(() => resolveRdsSshTunnelConfig({ ...valid, ...bad }));
  }
});

test("buildSshArgs pins strict host key checking, forward failure exit, and keepalives", () => {
  const args = buildSshArgs(
    { sshHost: "13.239.85.156", sshUser: "ubuntu", rdsHost: sampleRdsHost, localPort: 15432, remotePort: 5432 },
    "/tmp/id_key",
    "/tmp/known_hosts",
  );
  assert.ok(args.includes("StrictHostKeyChecking=yes"));
  assert.ok(!args.includes("StrictHostKeyChecking=no"));
  assert.ok(args.includes("ExitOnForwardFailure=yes"));
  assert.ok(args.includes("BatchMode=yes"));
  assert.ok(args.includes("IdentitiesOnly=yes"));
  assert.ok(args.includes("ServerAliveInterval=15"));
  assert.ok(args.includes(`127.0.0.1:15432:${sampleRdsHost}:5432`));
  assert.equal(args.at(-1), "ubuntu@13.239.85.156");
});

test("createTunnelFiles writes 0600 key and known_hosts and cleans up", () => {
  const files = createTunnelFiles({
    sshHost: "13.239.85.156",
    privateKey: `${samplePrivateKey}\n`,
    hostPublicKey: sampleEd25519Pub,
  });
  assert.equal(statSync(files.keyPath).mode & 0o777, 0o600);
  assert.equal(statSync(files.knownHostsPath).mode & 0o777, 0o600);
  assert.equal(statSync(files.dir).mode & 0o777, 0o700);
  files.cleanup();
  assert.equal(existsSync(files.dir), false);
});

test("waitForLocalPort succeeds on open TCP listener and fails fast when process dies", async () => {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  try {
    await waitForLocalPort(port, () => true, 2000);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
  await assert.rejects(() => waitForLocalPort(port, () => false, 2000), /exited before becoming ready/);
});

test("sydneyRdsDatabase routes through 127.0.0.1:15432 while preserving RDS TLS servername", () => {
  const dir = mkdtempSync(join(tmpdir(), "rio-rds-tunnel-ca-"));
  try {
    const caPath = join(dir, "ca.pem");
    const pwPath = join(dir, "pw");
    execFileSync("openssl", [
      "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
      "-subj", `/CN=${sampleRdsHost}`, "-addext", `subjectAltName=DNS:${sampleRdsHost}`,
      "-addext", "basicConstraints=critical,CA:TRUE",
      "-keyout", join(dir, "tls.key"), "-out", caPath,
    ], { stdio: "pipe" });
    writeFileSync(pwPath, "test-secret\n", { mode: 0o600 });

    const db = sydneyRdsDatabase({
      NODE_ENV: "production",
      RIO_RDS_STAGE: "official",
      RIO_RDS_REGION: "ap-southeast-2",
      RIO_RDS_DATABASE: "rio_kolam",
      RIO_RDS_HOST: sampleRdsHost,
      RIO_RDS_CA_FILE: caPath,
      RIO_PRIVATE_PHOTO_RDS_PASSWORD_FILE: pwPath,
      RIO_RDS_SSH_TUNNEL: "true",
    }, "rio_official_photo_writer");

    assert.equal(db.host, "127.0.0.1");
    assert.equal(db.port, 15432);
    assert.equal(db.ssl.rejectUnauthorized, true);
    assert.equal(db.ssl.servername, sampleRdsHost);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
