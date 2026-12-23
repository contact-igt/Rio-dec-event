import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { S3Client } from "@aws-sdk/client-s3";
import express from "express";
import sharp from "sharp";
import { adminAuth, createAdminAccount, readAdminAccount } from "../src/admin-auth.ts";
import { adminLiveImageRole, createAdminImageSigner, createImagePreview } from "../src/admin-images.ts";
import { adminReadApi } from "../src/admin-read.ts";
import { createAdminApp } from "../src/admin-server.ts";
import { createApp } from "../src/app.ts";
import { judgeReadScope } from "../src/judging.ts";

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

test("view variant generates bounded 2048px WebP with EXIF orientation, deduplicates reads, and preserves original", async () => {
  const source = await sharp({ create: { width: 4000, height: 3000, channels: 3, background: "#AE7340" } })
    .jpeg({ quality: 90 })
    .withMetadata({ orientation: 6 })
    .toBuffer();
  let reads = 0;
  const view = createImagePreview(async () => {
    reads++;
    return source;
  }, { maxSize: 2048, quality: 82, maxOutputBytes: 768 * 1024, maxCacheEntries: 32 });

  const [first, second] = await Promise.all([view("k1"), view("k1")]);
  assert.equal(first, second);
  assert.equal(await view("k1"), first);
  assert.equal(reads, 1);

  const meta = await sharp(first).metadata();
  assert.deepEqual([meta.format, meta.width, meta.height], ["webp", 1536, 2048]);

  const origMeta = await sharp(source).metadata();
  assert.deepEqual([origMeta.width, origMeta.height, origMeta.orientation], [4000, 3000, 6]);
});

test("admin image routes enforce auth/scope, serve variant=view, and return 503 instead of original fallback on failure", async (t) => {
  const origin = "https://admin.example.invalid";
  const password = "judge-test-password-14";
  const adminAccount = await createAdminAccount("admin@example.com", password);
  const judgeAccount = await createAdminAccount("judge@example.com", password);
  const assignedRound = randomUUID();
  const otherRound = randomUUID();
  const submissionId = randomUUID();
  const viewBuffer = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#303573" } }).webp().toBuffer();
  let previewShouldFail = false;

  const mockDb = {
    submissionImage: {
      findFirst: async ({ where }) => {
        const rounds = where.submission?.roundId?.in;
        if (Array.isArray(rounds) && !rounds.includes(assignedRound)) return null;
        return {
          objectKey: `private-photo-tests/${assignedRound}/${submissionId}/main-${"a".repeat(64)}.jpg`,
          kind: "MAIN",
          contentType: "image/jpeg",
          submission: { id: submissionId, roundId: assignedRound },
        };
      },
    },
  };

  const signImage = Object.assign(
    async () => "https://rio-kolam-submissions-dev-sydney.s3.ap-southeast-2.amazonaws.com/original",
    {
      preview: async (_img, _round, _sub, variant) => {
        if (previewShouldFail) return undefined;
        assert.ok(variant === "preview" || variant === "view");
        return viewBuffer;
      },
    },
  );

  const app = express();
  app.use("/api/admin", adminAuth(adminAccount, origin, Date.now, {
    account: async (email) => email === judgeAccount.email ? { ...judgeAccount, id: randomUUID(), version: 1 } : null,
    active: async () => true,
  }));
  let allowRound = true;
  app.use("/api/admin", (req, res, next) => {
    if (res.locals.staff?.role === "JUDGE") {
      res.locals.judgeScope = { rounds: allowRound ? [assignedRound] : [otherRound], finalized: [] };
    }
    next();
  }, adminReadApi(mockDb, signImage));

  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}/api/admin`;

  assert.equal((await fetch(`${base}/submissions/RIO001-W1-01/images/MAIN?variant=view`)).status, 401);

  const login = await fetch(`${base}/auth/judge-login`, {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ email: judgeAccount.email, password }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get("set-cookie").split(";")[0];

  allowRound = false;
  assert.equal((await fetch(`${base}/submissions/RIO001-W1-01/images/MAIN?variant=view`, { headers: { cookie } })).status, 404);

  allowRound = true;
  const okView = await fetch(`${base}/submissions/RIO001-W1-01/images/MAIN?variant=view`, { headers: { cookie } });
  assert.equal(okView.status, 200);
  assert.equal(okView.headers.get("content-type"), "image/webp");
  assert.equal(okView.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(Buffer.from(await okView.arrayBuffer()), viewBuffer);

  previewShouldFail = true;
  const failedView = await fetch(`${base}/submissions/RIO001-W1-01/images/MAIN?variant=view`, { headers: { cookie }, redirect: "manual" });
  assert.equal(failedView.status, 503);
  assert.equal((await failedView.json()).code, "IMAGE_PREVIEW_UNAVAILABLE");

  const original = await fetch(`${base}/submissions/RIO001-W1-01/images/MAIN`, { headers: { cookie }, redirect: "manual" });
  assert.equal(original.status, 302);
});

test("judgeReadScope enforces role/competition isolation via roundDb without touching rounds on judging DB", async () => {
  const activeComp = randomUUID();
  const assignedRound = randomUUID();
  const otherCompRound = randomUUID();
  const judgeId = randomUUID();
  let queries = [];
  let assignedRounds = [];

  const restrictedJudgingDb = {
    judgingAssignment: {
      findMany: async ({ where }) => {
        if ("round" in where) throw new Error("permission denied for table rounds");
        queries.push({ op: "assignments", where });
        return assignedRounds.map((roundId) => ({ roundId }));
      },
    },
    $queryRaw: async () => {
      queries.push({ op: "finalized" });
      return [{ submissionId: randomUUID() }];
    },
  };

  const authorizedAdminReaderDb = {
    round: {
      findMany: async ({ where }) => {
        queries.push({ op: "roundDb", where });
        assert.equal(where.competitionId, activeComp);
        return (where.id?.in ?? []).filter((id) => id === assignedRound).map((id) => ({ id }));
      },
    },
  };

  const app = express();
  app.use((_req, res, next) => {
    res.locals.staff = { role: "JUDGE", id: judgeId, email: "judge@example.com", version: 1 };
    res.locals.competitionId = activeComp;
    next();
  }, judgeReadScope(restrictedJudgingDb, true, true, authorizedAdminReaderDb), (_req, res) => res.json(res.locals.judgeScope));

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    assert.equal((await fetch(`${base}/judges`)).status, 403);
    assert.equal((await fetch(`${base}/submissions`, { method: "POST" })).status, 403);

    queries = [];
    assignedRounds = [];
    const emptyRes = await fetch(`${base}/submissions`);
    assert.equal(emptyRes.status, 200);
    assert.deepEqual(await emptyRes.json(), { rounds: [], finalized: [] });
    assert.equal(queries.length, 1);

    queries = [];
    assignedRounds = [assignedRound, otherCompRound];
    const scopedRes = await fetch(`${base}/submissions`);
    assert.equal(scopedRes.status, 200);
    const scoped = await scopedRes.json();
    assert.deepEqual(scoped.rounds, [assignedRound]);
    assert.equal(scoped.finalized.length, 1);
    assert.equal(queries.length, 3);
    assert.equal(queries[1].op, "roundDb");
    assert.equal(queries[1].where.competitionId, activeComp);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("createAdminApp serves judge /auth/me, /rounds, /participants, /submissions and logs sanitized 503 errors", async (t) => {
  const origin = "https://admin.example.invalid";
  const password = "judge-test-password-14";
  const adminAccount = await createAdminAccount("admin@example.com", password);
  const judgeAccount = await createAdminAccount("judge@example.com", password);
  const judgeId = randomUUID();
  const compId = randomUUID();
  const roundId = randomUUID();
  let failDb = false;

  const mockAdminDb = {
    $queryRaw: async () => [{ id: compId, status: "ACTIVE" }],
    round: {
      findMany: async ({ where, select }) => {
        if (where?.id?.in && select?.id && !select?.opensAt) return [{ id: roundId }];
        return [{ number: 1, status: "OPEN", opensAt: new Date(Date.now() - 60_000), closesAt: new Date(Date.now() + 60_000), exclusiveFinal: false, _count: { submissions: 1 } }];
      },
    },
    participant: {
      count: async () => 1,
      findMany: async () => [{ publicId: "RIO001", name: "Synthetic", createdAt: new Date(), _count: { submissions: 1 } }],
    },
    submission: {
      count: async () => 1,
      findMany: async () => [{
        id: randomUUID(), publicId: "RIO-1", roundId, slot: 1, submittedAt: new Date(), status: "SUBMITTED",
        participant: { publicId: "RIO001", name: "Synthetic" }, round: { number: 1, exclusiveFinal: false }, images: [{ kind: "MAIN" }],
      }],
    },
  };

  const mockJudgingDb = {
    judge: {
      findUnique: async ({ where }) => where.email === judgeAccount.email
        ? { id: judgeId, active: true, sessionVersion: 1, salt: judgeAccount.salt.toString("hex"), passwordHash: judgeAccount.hash.toString("hex") }
        : null,
      findFirst: async () => ({ id: judgeId }),
    },
    judgingAssignment: {
      findMany: async () => {
        if (failDb) {
          const err = new Error("SELECT * FROM secret WHERE token='super-secret-token' AND phone='+919876543210'");
          err.code = "42501";
          throw err;
        }
        return [{ roundId }];
      },
    },
    $queryRaw: async () => [],
  };

  const app = createAdminApp({
    db: mockAdminDb,
    judging: mockJudgingDb,
    account: adminAccount,
    origin,
    clientWorkflow: true,
    weeklyScoring: true,
    reusable: true,
    official: true,
  });

  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}/api/admin`;

  const login = await fetch(`${base}/auth/judge-login`, {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ email: judgeAccount.email, password }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get("set-cookie").split(";")[0];

  assert.equal((await fetch(`${base}/auth/me`, { headers: { cookie } })).status, 200);
  assert.equal((await fetch(`${base}/rounds`, { headers: { cookie } })).status, 200);
  assert.equal((await fetch(`${base}/participants`, { headers: { cookie } })).status, 200);
  const subsRes = await fetch(`${base}/submissions`, { headers: { cookie } });
  assert.equal(subsRes.status, 200);
  assert.deepEqual((await subsRes.json()).reviewCounts, { reviewed: 0, pending: 1 });

  const logged = [];
  const origError = console.error;
  console.error = (...args) => logged.push(args.join(" "));
  try {
    failDb = true;
    const errRes = await fetch(`${base}/rounds`, { headers: { cookie } });
    assert.equal(errRes.status, 503);
    assert.deepEqual(await errRes.json(), { code: "ADMIN_UNAVAILABLE" });
  } finally {
    console.error = origError;
  }
  assert.equal(logged.length, 1);
  assert.match(logged[0], /status=503 path=\/api\/admin\/rounds name=Error code=42501/);
  assert.doesNotMatch(logged[0], /super-secret-token|919876543210|SELECT/);
});

test("GET /submissions returns single-request reviewCounts for judges with pagination and filtering", async (t) => {
  const origin = "https://admin.example.invalid";
  const password = "judge-test-password-14";
  const adminAccount = await createAdminAccount("admin@example.com", password);
  const judgeAccount = await createAdminAccount("judge@example.com", password);
  const assignedRound = randomUUID();
  const s1 = randomUUID();
  const s2 = randomUUID();
  const s3 = randomUUID();
  let dbCalls = 0;

  const entries = [
    { id: s1, publicId: `RIO-${s1}`, roundId: assignedRound, slot: 1, submittedAt: new Date(), status: "SUBMITTED",
      participant: { publicId: "RIO001", name: "Participant 1" }, round: { number: 1, exclusiveFinal: false }, images: [{ kind: "MAIN" }] },
    { id: s2, publicId: `RIO-${s2}`, roundId: assignedRound, slot: 2, submittedAt: new Date(), status: "SUBMITTED",
      participant: { publicId: "RIO002", name: "Participant 2" }, round: { number: 1, exclusiveFinal: false }, images: [{ kind: "MAIN" }] },
    { id: s3, publicId: `RIO-${s3}`, roundId: assignedRound, slot: 1, submittedAt: new Date(), status: "SUBMITTED",
      participant: { publicId: "RIO003", name: "Participant 3" }, round: { number: 1, exclusiveFinal: false }, images: [{ kind: "MAIN" }] },
  ];
  const finalizedIds = [s1];

  const filterEntries = (where) => entries.filter((entry) => {
    if (where.roundId?.in && !where.roundId.in.includes(entry.roundId)) return false;
    if (where.id?.in && !where.id.in.includes(entry.id)) return false;
    if (where.id?.notIn && where.id.notIn.includes(entry.id)) return false;
    return true;
  });

  const mockDb = {
    submission: {
      count: async ({ where }) => { dbCalls++; return filterEntries(where).length; },
      findMany: async ({ where, take = 8, skip = 0 }) => { dbCalls++; return filterEntries(where).slice(skip, skip + take); },
    },
  };

  const app = express();
  app.use("/api/admin", adminAuth(adminAccount, origin, Date.now, {
    account: async (email) => email === judgeAccount.email ? { ...judgeAccount, id: randomUUID(), version: 1 } : null,
    active: async () => true,
  }));
  app.use("/api/admin", (_req, res, next) => {
    if (res.locals.staff?.role === "JUDGE") {
      res.locals.judgeScope = { rounds: [assignedRound], finalized: finalizedIds };
    }
    next();
  }, adminReadApi(mockDb));

  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}/api/admin`;

  const login = await fetch(`${base}/auth/judge-login`, {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ email: judgeAccount.email, password }),
  });
  const cookie = login.headers.get("set-cookie").split(";")[0];

  dbCalls = 0;
  const start = performance.now();
  const allRes = await fetch(`${base}/submissions?page=1&limit=2&sort=newest`, { headers: { cookie } });
  const elapsedMs = (performance.now() - start).toFixed(2);
  assert.equal(allRes.status, 200);
  const allPayload = await allRes.json();
  assert.equal(allPayload.total, 3);
  assert.equal(allPayload.rows.length, 2);
  assert.deepEqual(allPayload.reviewCounts, { reviewed: 1, pending: 2 });
  assert.equal(dbCalls, 3);

  const reviewedRes = await fetch(`${base}/submissions?page=1&limit=8&review=reviewed`, { headers: { cookie } });
  assert.equal(reviewedRes.status, 200);
  const reviewedPayload = await reviewedRes.json();
  assert.equal(reviewedPayload.total, 1);
  assert.deepEqual(reviewedPayload.reviewCounts, { reviewed: 1, pending: 2 });
  assert.equal(reviewedPayload.rows[0].reviewStatus, "Reviewed");

  t.diagnostic(`Single /submissions call with reviewCounts completed in ${elapsedMs}ms (${dbCalls} parallel DB calls vs 3 HTTP requests)`);
});

test("admin participant detail returns multi-day submission history and total photograph count for RIO241 without selecting entryKey", async (t) => {
  const origin = "https://admin.example";
  const account = await createAdminAccount("admin@example.invalid", "AdminPass123456!");
  const requestedEntrySelects = [];
  const sampleEntries = [
    {
      id: "00000000-0000-4000-8000-000000000103",
      roundId: "00000000-0000-4000-8000-000000000001",
      publicId: "RIO-00000000-0000-4000-8000-000000000103",
      slot: 3,
      submittedAt: new Date("2026-12-22T08:00:00Z"),
      status: "SUBMITTED",
      participant: { publicId: "RIO241", name: "Ananya" },
      round: { number: 1, exclusiveFinal: false },
      images: [{ kind: "MAIN" }, { kind: "VERIFICATION" }],
    },
    {
      id: "00000000-0000-4000-8000-000000000102",
      roundId: "00000000-0000-4000-8000-000000000001",
      publicId: "RIO-sub-2",
      slot: 2,
      submittedAt: new Date("2026-12-21T08:00:00Z"),
      status: "SUBMITTED",
      participant: { publicId: "RIO241", name: "Ananya" },
      round: { number: 1, exclusiveFinal: false },
      images: [{ kind: "MAIN" }, { kind: "VERIFICATION" }],
    },
    {
      id: "00000000-0000-4000-8000-000000000101",
      roundId: "00000000-0000-4000-8000-000000000001",
      publicId: "RIO-sub-1",
      slot: 1,
      submittedAt: new Date("2026-12-20T09:05:00Z"),
      status: "SUBMITTED",
      participant: { publicId: "RIO241", name: "Ananya" },
      round: { number: 1, exclusiveFinal: false },
      images: [{ kind: "MAIN" }, { kind: "VERIFICATION" }],
    },
  ];
  function assertNoEntryKey(select) {
    requestedEntrySelects.push(select);
    assert.equal("entryKey" in (select ?? {}), false);
  }
  const db = {
    $transaction: async (fn) => fn(db),
    participant: {
      count: async () => 1,
      findUnique: async ({ where, select }) => {
        assertNoEntryKey(select?.submissions?.select);
        if (where.publicId !== "RIO241") return null;
        return {
          publicId: "RIO241",
          name: "Ananya",
          age: 29,
          whatsapp: "+919876543210",
          email: null,
          locality: "Adyar",
          address: "10 Temple Street",
          consentAt: new Date("2026-12-20T09:00:00Z"),
          createdAt: new Date("2026-12-20T09:00:00Z"),
          _count: { submissions: 3 },
          submissions: sampleEntries,
        };
      },
    },
    round: {
      findMany: async () => [{
        number: 1,
        status: "OPEN",
        opensAt: new Date("2026-12-19T00:00:00Z"),
        closesAt: new Date("2026-12-26T00:00:00Z"),
        exclusiveFinal: false,
        _count: { submissions: 3 },
      }],
    },
    submission: {
      count: async () => 3,
      findMany: async ({ select }) => {
        assertNoEntryKey(select);
        return sampleEntries;
      },
      findUnique: async ({ select }) => {
        assertNoEntryKey(select);
        return {
          ...sampleEntries[0],
          participant: {
            publicId: "RIO241", name: "Ananya", age: 29, whatsapp: "+919876543210",
            email: null, locality: "Adyar", address: "10 Temple Street",
            consentAt: new Date("2026-12-20T09:00:00Z"), createdAt: new Date("2026-12-20T09:00:00Z"),
            _count: { submissions: 3 },
          },
        };
      },
      findFirst: async ({ select }) => {
        assertNoEntryKey(select);
        return {
          ...sampleEntries[0],
          participant: {
            publicId: "RIO241", name: "Ananya", age: 29, whatsapp: "+919876543210",
            email: null, locality: "Adyar", address: "10 Temple Street",
            consentAt: new Date("2026-12-20T09:00:00Z"), createdAt: new Date("2026-12-20T09:00:00Z"),
            _count: { submissions: 3 },
          },
        };
      },
    },
    submissionImage: {
      count: async ({ where }) => (where?.submission?.participant?.publicId === "RIO241" ? 6 : 0),
    },
  };

  const app = createAdminApp({ db, account, origin });
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}/api/admin`;

  const login = await fetch(`${base}/auth/login`, {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ email: account.email, password: "AdminPass123456!" }),
  });
  const cookie = login.headers.get("set-cookie").split(";")[0];

  const res = await fetch(`${base}/participants/RIO241?page=1&limit=30`, { headers: { cookie } });
  assert.equal(res.status, 200);
  const detail = await res.json();
  assert.equal(detail.publicId, "RIO241");
  assert.equal(detail._count.submissions, 3);
  assert.equal(detail.totalPhotos, 6);
  assert.equal(detail.submissions.length, 3);
  assert.deepEqual(
    detail.submissions.map((s) => s.submittedAt.slice(0, 10)),
    ["2026-12-22", "2026-12-21", "2026-12-20"],
  );
  assert.ok(detail.submissions.every((s) => s.images.length === 2));

  assert.equal((await fetch(`${base}/dashboard`, { headers: { cookie } })).status, 200);
  assert.equal((await fetch(`${base}/submissions`, { headers: { cookie } })).status, 200);
  assert.equal((await fetch(`${base}/submissions/RIO241-W1-03`, { headers: { cookie } })).status, 200);
  assert.equal(requestedEntrySelects.length, 6);
});
