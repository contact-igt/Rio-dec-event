import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { S3Client } from "@aws-sdk/client-s3";
import sharp from "sharp";
import { createAdminAccount, readAdminAccount } from "../src/admin-auth.ts";
import { adminLiveImageRole, createAdminImageSigner, createImagePreview } from "../src/admin-images.ts";
import { createAdminApp } from "../src/admin-server.ts";
import { createApp } from "../src/app.ts";

test("private preview bounds image dimensions, deduplicates reads and keeps originals intact", async () => {
  const source = await sharp({ create: { width: 1600, height: 900, channels: 3, background: "#AE7340" } }).jpeg().toBuffer();
  let reads = 0;
  const preview = createImagePreview(async () => { reads++; return source; });
  const [first, second] = await Promise.all([preview("a"), preview("a")]);
  assert.equal(first, second);
  assert.equal(await preview("a"), first);
  assert.equal(reads, 1);
  const rendered = await sharp(first).metadata();
  assert.deepEqual([rendered.format, rendered.width, rendered.height], ["webp", 512, 288]);
  assert.equal((await sharp(source).metadata()).width, 1600);
  await preview("b");
  assert.equal(reads, 2);
  assert.equal(await createImagePreview(async () => Buffer.from("bad input"))("key"), undefined);
});

test("the baseline server does not mount any admin routes", async (t) => {
  const server = createApp(undefined, async () => {}).listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;
  assert.equal((await fetch(base + "/api/health")).status, 200);
  assert.equal((await fetch(base + "/api/ready")).status, 200);
  assert.equal((await fetch(base + "/api/admin/participants")).status, 404);
  assert.equal((await fetch(base + "/api/admin/auth/login", { method: "POST" })).status, 404);
});

test("private admin sessions enforce origin, authorization, expiration, logout and throttling", async (t) => {
  const origin = "https://admin.example.invalid";
  const gateway = randomBytes(32).toString("hex");
  const authorization = `Bearer ${gateway}`;
  const password = randomBytes(24).toString("hex");
  const account = await createAdminAccount("admin@example.invalid", password);
  let now = 1_000;
  const s = createAdminApp({ db: {}, account, origin, now: () => now, gatewayToken: gateway }).listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve) => s.close(resolve)));
  await once(s, "listening");
  const url = `http://127.0.0.1:${s.address().port}/api/admin`;
  const login = (body, suppliedOrigin = origin) => fetch(url + "/auth/login", {
    method: "POST", headers: { authorization, origin: suppliedOrigin, "content-type": "application/json" }, body: JSON.stringify(body),
  });
  const profile = (cookie) => fetch(url + "/auth/me", { headers: { authorization, cookie } });
  assert.equal((await fetch(url + "/participants", { headers: { authorization } })).status, 401);
  assert.equal((await fetch(url + "/submissions/RIO-DEMO-" + randomUUID() + "/images/MAIN", { headers: { authorization } })).status, 401);
  const ungated = await fetch(url + "/auth/login", {
    method: "POST", headers: { origin, "content-type": "application/json" }, body: "{",
  });
  assert.equal(ungated.status, 401);
  assert.equal((await ungated.json()).code, "GATEWAY_AUTH_REQUIRED");
  assert.equal((await login({ email: account.email, password }, "https://other.example.invalid")).status, 403);
  assert.equal((await login({ email: "", password })).status, 400);
  assert.equal((await login({ email: account.email, password: "wrong" })).status, 401);
  const response = await login({ email: account.email, password });
  const cookieHeader = response.headers.get("set-cookie");
  assert.match(cookieHeader, /HttpOnly/);
  assert.match(cookieHeader, /Secure/);
  assert.match(cookieHeader, /SameSite=Strict/);
  assert.match(cookieHeader, /Max-Age=1800/);
  const cookie = cookieHeader.split(";")[0];
  assert.equal((await fetch(url + "/auth/me", { headers: { cookie } })).status, 401);
  assert.deepEqual(await response.json(), { email: account.email, role: "ADMIN" });
  assert.equal((await profile(cookie + "; " + cookie)).status, 401);
  assert.equal((await profile(cookie)).status, 200);
  assert.equal((await fetch(url + "/auth/logout", { method: "POST", headers: { authorization, origin: "https://other.example.invalid", cookie } })).status, 403);
  assert.equal((await profile(cookie)).status, 200);
  assert.equal((await fetch(url + "/auth/logout", { method: "POST", headers: { authorization, origin, cookie } })).status, 204);
  assert.equal((await profile(cookie)).status, 401);
  const later = await login({ email: account.email, password });
  const laterCookie = later.headers.get("set-cookie").split(";")[0];
  now += 30 * 60_000;
  assert.equal((await profile(laterCookie)).status, 401);
  for (let i = 0; i < 5; i++) assert.equal((await login({ email: account.email, password: "wrong" })).status, 401);
  const limited = await login({ email: account.email, password });
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get("retry-after")) > 0);
  now += Number(limited.headers.get("retry-after")) * 1000;
  assert.equal((await login({ email: account.email, password })).status, 200);
});

test("a staged named administrator can sign in without replacing the existing account", async (t) => {
  const origin = "http://127.0.0.1:3001";
  const primaryPassword = randomBytes(24).toString("hex");
  const candidatePassword = randomBytes(24).toString("hex");
  const account = await createAdminAccount("primary@example.invalid", primaryPassword);
  const created = await createAdminAccount("candidate@example.invalid", candidatePassword, "Rio Hospital");
  const directory = await mkdtemp(join(tmpdir(), "rio-candidate-test-"));
  const file = join(directory, "account.json");
  t.after(async () => { await unlink(file); await rmdir(directory); });
  await writeFile(file, JSON.stringify({ ...created, salt: created.salt.toString("hex"), hash: created.hash.toString("hex") }),
    { mode: 0o600 });
  const candidate = readAdminAccount(file);
  assert.throws(() => createAdminApp({ db: {}, account, candidate: account, origin }), /distinct addresses/);
  await assert.rejects(createAdminAccount(candidate.email, candidatePassword, "Unexpected\nName"));
  const server = createAdminApp({ db: {}, account, candidate, origin }).listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}/api/admin/auth`;
  const login = (email, password) => fetch(base + "/login", {
    method: "POST", headers: { origin, "content-type": "application/json" }, body: JSON.stringify({ email, password }),
  });
  assert.equal((await login(candidate.email, primaryPassword)).status, 401);
  for (const [identity, password, displayName] of [[account, primaryPassword, undefined], [candidate, candidatePassword, "Rio Hospital"]]) {
    const response = await login(identity.email, password);
    assert.equal(response.status, 200);
    const cookie = response.headers.get("set-cookie").split(";")[0];
    const profile = await fetch(base + "/me", { headers: { cookie } });
    assert.equal(profile.status, 200);
    assert.equal((await profile.json()).displayName, displayName);
  }
});

test("Sydney photo signer pins owner, region, completed-entry namespace and short lifetime", async () => {
  assert.equal(adminLiveImageRole("123456789012", "arn:aws:iam::123456789012:role/rio-kolam-admin-image-reader"),
    "arn:aws:iam::123456789012:role/rio-kolam-admin-image-reader");
  assert.throws(() => adminLiveImageRole("123456789012", "arn:aws:iam::000000000000:role/rio-kolam-admin-image-reader"));
  const client = new S3Client({ region: "ap-southeast-2", credentials: {
    accessKeyId: "offline-fixture", secretAccessKey: randomBytes(28).toString("hex"),
  } });
  const round = randomUUID();
  const id = randomUUID();
  const key = `private-photo-tests/${round}/${id}/main-${"a".repeat(64)}.png`;
  const photo = { kind: "MAIN", contentType: "image/png", objectKey: key };
  const sign = createAdminImageSigner("123456789012", client);
  const url = new URL(await sign(photo, round, id));
  assert.equal(url.hostname, "rio-kolam-submissions-dev-sydney.s3.ap-southeast-2.amazonaws.com");
  assert.equal(url.pathname, "/" + key);
  assert.equal(url.searchParams.get("X-Amz-Expires"), "60");
  assert.equal(url.searchParams.get("x-amz-expected-bucket-owner"), "123456789012");
  assert.equal(url.searchParams.get("response-cache-control"), "private, no-store");
  assert.throws(() => sign({ ...photo, kind: "VERIFICATION" }, round, id), /Invalid stored photo reference/);
  assert.throws(() => sign(photo, round, randomUUID()), /Invalid stored photo reference/);
});
