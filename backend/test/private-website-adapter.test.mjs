import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import sharp from "sharp";
import express from "express";
import { boundedPhotoUpload } from "../src/bounded-photo-upload.ts";
import { largePhotoBytes, multipartPhotoLimit, resolvePhotoLimitBytes, standardPhotoBytes } from "../src/photo-upload-limits.ts";
import { PrismaClient, Prisma } from "../src/generated/prisma/client.ts";
import { privatePhotoRoutes, requirePerson } from "../src/private-photo-routes.ts";
import { createPrivatePhotoSubmissions } from "../src/private-photo-submissions.ts";
import { createPrivateRegistrationApp, privateCompetitionRound } from "../src/private-registration-server.ts";
import { createAdminApp } from "../src/admin-server.ts";
import { createAdminAccount } from "../src/admin-auth.ts";
import { participantResults } from "../src/participant-results.ts";
import {
  createPrivateWebsiteAdapterApp,
  resolvePrivateWebsiteAdapterConfiguration,
} from "../src/private-website-adapter.ts";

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

async function listen(t, app) {
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))));
  await once(server, "listening");
  const { port } = server.address();
  return { port, origin: `http://127.0.0.1:${port}` };
}

test("upload capacity survives a client disconnect and leaves lookups available", async (t) => {
  const app = express();
  const reached = Promise.withResolvers();
  const release = Promise.withResolvers();
  let entered = 0;
  app.get("/status", (_request, response) => response.sendStatus(200));
  app.post("/", boundedPhotoUpload("1kb", async (_request, response) => {
    if (++entered === 2) reached.resolve();
    await release.promise;
    if (!response.destroyed) response.sendStatus(200);
  }));
  const { origin } = await listen(t, app);
  const retry = new AbortController();
  const send = (signal) => fetch(origin, { method: "POST", signal, body: new FormData() });
  const first = send();
  const second = send(retry.signal);
  void second.catch(() => {});
  try {
    await Promise.race([reached.promise, first.then(() => assert.fail("An upload returned before processing"))]);
    retry.abort();
    await assert.rejects(second, { name: "AbortError" });
    const busy = await send();
    assert.equal(busy.status, 429);
    assert.equal(busy.headers.get("retry-after"), "2");
    assert.equal((await fetch(origin + "/status")).status, 200);
  } finally {
    release.resolve();
  }
  assert.equal((await first).status, 200);
  assert.equal((await send()).status, 200);
});

test("photo bursts queue without increasing the number of active bodies", { timeout: 8000 }, async (t) => {
  const app = express();
  const busy = Promise.withResolvers();
  const drained = Promise.withResolvers();
  const starts = [];
  let active = 0;
  let peak = 0;
  app.post("/:id", boundedPhotoUpload("1kb", async (request, response) => {
    starts.push(request.params.id);
    peak = Math.max(peak, ++active);
    if (starts.length === 2) busy.resolve();
    await drained.promise;
    active--;
    response.sendStatus(201);
  }, "multipart/form-data", { capacity: 3, timeoutMs: 4000 }));
  const { origin } = await listen(t, app);
  const post = (id, signal) => fetch(origin+"/"+id,{ method:"POST",body:new FormData(),signal });
  const first = post(1);
  const second = post(2);
  try {
    await busy.promise;
    const overflow = await Promise.race([3,4,5,6].map((id) => post(id)));
    assert.equal(overflow.status,429);
    assert.equal(overflow.headers.get("retry-after"),"2");
    assert.deepEqual(starts.slice().sort(),["1","2"]);
  } finally {
    drained.resolve();
    await Promise.all([first,second]);
  }
  while (starts.length < 5) await new Promise((resolve) => setTimeout(resolve,10));
  assert.equal(peak,2);
});

test("queued uploads release their place on disconnect or timeout", { timeout: 8000 }, async (t) => {
  const app = express();
  const full = Promise.withResolvers();
  const release = Promise.withResolvers();
  let entered = 0;
  app.post("/", boundedPhotoUpload("1kb", async (_request, response) => {
    if (++entered===2) full.resolve();
    await release.promise;
    response.sendStatus(201);
  }, "multipart/form-data", { capacity: 1, timeoutMs: 120 }));
  const { origin } = await listen(t, app);
  const post = (signal) => fetch(origin,{ method:"POST",body:new FormData(),signal });
  const active = [post(),post()];
  try {
    await full.promise;
    const aborter = new AbortController();
    const waiting = post(aborter.signal);
    setTimeout(() => aborter.abort(),40);
    await assert.rejects(waiting,{ name:"AbortError" });
    assert.equal((await post()).status,429);
    assert.equal(entered,2);
    const retry = post();
    release.resolve();
    assert.equal((await retry).status,201);
  } finally {
    release.resolve();
    assert.deepEqual((await Promise.all(active)).map((result)=>result.status),[201,201]);
  }
});

test("hosted demo requires its proxy bearer and an origin-bound unexpired upload request", async (t) => {
  const site = "https://registration.example.invalid";
  const gateway = "https://gateway.example.invalid";
  const proxyToken = randomBytes(32).toString("hex");
  const now = Date.now();
  t.mock.method(Date, "now", () => now);
  const { app } = createPrivateWebsiteAdapterApp({
    adapterOrigin: site, upstreamBaseUrl: "http://127.0.0.1:4001", upstreamOrigin: "http://127.0.0.1:4401",
    operatorToken: token, staticDir: ".", indianMobiles: true, participantWorkflow: true,
    hosted: { gatewayOrigin: gateway, token: proxyToken, returningKey: randomBytes(32).toString("base64url") },
  }, () => assert.fail("Unauthorized or malformed requests must never reach the private API"));
  const { origin } = await listen(t, app);
  const status = `${origin}/api/private-test/status`;
  const upload = `${origin}/api/private-test/submissions`;
  assert.equal((await fetch(status)).status, 401);
  const capability = await fetch(status, { headers: { Authorization: `Bearer ${proxyToken}` } });
  assert.equal(capability.status, 200);
  assert.equal(capability.headers.get("cache-control"), "no-store");
  const { uploadOrigin, uploadTicket } = await capability.json();
  assert.equal(uploadOrigin, gateway);
  const preflight = await fetch(upload, { method: "OPTIONS", headers: { Origin: site } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), site);
  const submit = (ticket, requestOrigin = site) => fetch(upload, {
    method: "POST", headers: { Origin: requestOrigin, "X-RIO-Demo-Ticket": ticket },
  });
  assert.equal((await submit(uploadTicket, "https://wrong.example.invalid")).status, 403);
  assert.equal((await submit("")).status, 401);
  const deadline = now;
  const expiredSignature = createHmac("sha256", proxyToken).update(`RIO registration upload:${deadline}`).digest("base64url");
  assert.equal((await submit(`${deadline}.${expiredSignature}`)).status, 401);
  assert.equal((await submit(uploadTicket)).status, 400);
  assert.equal((await fetch(`${origin}/`)).status, 404);
});

test("guest status and upload tickets require the isolated photo backend and expire together", async (t) => {
  const site = "https://registration.example.invalid";
  const proxyToken = randomBytes(32).toString("hex");
  let now = Date.now();
  const demoDeadline = now + 30_000;
  t.mock.method(Date, "now", () => now);
  let upstreamDeadline = demoDeadline + 1;
  const { app } = createPrivateWebsiteAdapterApp({
    adapterOrigin: site, upstreamBaseUrl: "http://127.0.0.1:4001", upstreamOrigin: "http://127.0.0.1:4401",
    operatorToken: token, staticDir: ".", indianMobiles: true, participantWorkflow: true,
    hosted: { gatewayOrigin: "https://gateway.example.invalid", token: proxyToken,
      returningKey: randomBytes(32).toString("base64url"), demoDeadline },
  }, async (url, options) => {
    assert.equal(url, "http://127.0.0.1:4001/api/client-demo");
    assert.equal(options.headers.Authorization, `Bearer ${token}`);
    return Response.json({ expiresAt: upstreamDeadline });
  });
  const { origin } = await listen(t, app);
  const status = () => fetch(`${origin}/api/private-test/status`, { headers: { Authorization: `Bearer ${proxyToken}` } });
  assert.equal((await status()).status, 503);
  upstreamDeadline = demoDeadline;
  const ready = await status();
  assert.equal(ready.status, 200);
  const proof = await ready.json();
  assert.equal(proof.demoDeadline, demoDeadline);
  assert.equal(Number(proof.uploadTicket.split(".")[0]), demoDeadline);
  const submit = await fetch(`${origin}/api/private-test/registrations`, {
    method: "POST", headers: { Origin: site, Authorization: `Bearer ${proxyToken}` },
  });
  assert.equal(submit.status, 503);
  now = demoDeadline;
  assert.equal((await status()).status, 403);
});

test("adapter configuration fails closed and rejects unsafe ports, origins, and tokens", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "rio-adapter-cfg-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, "index.html"), "<!doctype html><html><body>ok</body></html>");
  await writeFile(join(dir, ".env"), "SECRET=nope");
  const tokenFile = join(dir, "operator-token");
  await writeFile(tokenFile, `${token}\n`, { mode: 0o600 });

  const valid = {
    ENABLE_PRIVATE_WEBSITE_ADAPTER: "true",
    RIO_PRIVATE_ADAPTER_PORT: "4300",
    RIO_PRIVATE_API_BASE_URL: "http://127.0.0.1:4401",
    RIO_PRIVATE_OPERATOR_TOKEN: token,
    RIO_PRIVATE_WEBSITE_STATIC_DIR: dir,
  };

  assert.equal(resolvePrivateWebsiteAdapterConfiguration(valid).port, 4300);
  const workflow = { RIO_PRIVATE_WEBSITE_PARTICIPANT_WORKFLOW: "true" };
  assert.equal(resolvePrivateWebsiteAdapterConfiguration({
    ...valid, ...workflow, RIO_PRIVATE_WEBSITE_INDIAN_MOBILES: "true",
  }).indianMobiles, true);
  assert.equal(resolvePrivateWebsiteAdapterConfiguration({
    ...valid, ...workflow, RIO_PRIVATE_WEBSITE_HTTPS_ORIGIN: "https://registration.example.invalid",
  }).adapterOrigin, "https://registration.example.invalid");
  assert.equal(
    resolvePrivateWebsiteAdapterConfiguration({
      ...valid,
      RIO_PRIVATE_OPERATOR_TOKEN: undefined,
      RIO_PRIVATE_OPERATOR_TOKEN_FILE: tokenFile,
    }).operatorToken,
    token,
  );
  const gatewayTokenFile = join(dir, "gateway-token");
  const returningKeyFile = join(dir, "returning-key");
  await writeFile(gatewayTokenFile, `${randomBytes(32).toString("hex")}\n`, { mode: 0o600 });
  await writeFile(returningKeyFile, `${randomBytes(32).toString("base64url")}\n`, { mode: 0o600 });
  const hosted = {
    ...valid, ...workflow,
    RIO_PRIVATE_WEBSITE_INDIAN_MOBILES: "true",
    RIO_PRIVATE_API_BASE_URL: "http://127.0.0.1:4001",
    RIO_PRIVATE_WEBSITE_HTTPS_ORIGIN: "https://registration.example.invalid",
    RIO_PRIVATE_WEBSITE_GATEWAY_ORIGIN: "https://13.239.85.156",
    RIO_PRIVATE_WEBSITE_GATEWAY_TOKEN_FILE: gatewayTokenFile,
    RIO_PRIVATE_WEBSITE_RETURNING_KEY_FILE: returningKeyFile,
  };
  assert.equal(resolvePrivateWebsiteAdapterConfiguration(hosted).hosted.gatewayOrigin, "https://13.239.85.156");
  const railwayToken = randomBytes(32).toString("hex");
  const railwayReturningKey = randomBytes(32).toString("base64url");
  const railwayHosted = {
    ENABLE_PRIVATE_WEBSITE_ADAPTER: "true",
    HOST: "0.0.0.0",
    PORT: "8080",
    RIO_PRIVATE_API_BASE_URL: "http://rio-registration.railway.internal:9001",
    RIO_PRIVATE_API_ORIGIN: "http://127.0.0.1:4401",
    RIO_PRIVATE_OPERATOR_TOKEN: token,
    RIO_PRIVATE_WEBSITE_STATIC_DIR: dir,
    RIO_PRIVATE_WEBSITE_PARTICIPANT_WORKFLOW: "true",
    RIO_PRIVATE_WEBSITE_INDIAN_MOBILES: "true",
    RIO_PRIVATE_WEBSITE_HTTPS_ORIGIN: "https://rio-dec-event.vercel.app",
    RIO_PRIVATE_WEBSITE_GATEWAY_ORIGIN: "https://rio-adapter.up.railway.app",
    RIO_REGISTRATION_PROXY_TOKEN: railwayToken,
    RIO_WEBSITE_RETURNING_KEY: railwayReturningKey,
  };
  const resolvedRailway = resolvePrivateWebsiteAdapterConfiguration(railwayHosted);
  assert.equal(resolvedRailway.host, "0.0.0.0");
  assert.equal(resolvedRailway.port, 8080);
  assert.equal(resolvedRailway.upstreamBaseUrl, "http://rio-registration.railway.internal:9001");
  assert.equal(resolvedRailway.hosted.gatewayOrigin, "https://rio-adapter.up.railway.app");
  assert.equal(resolvedRailway.hosted.token, railwayToken);
  assert.equal(resolvedRailway.hosted.returningKey, railwayReturningKey);
  assert.throws(() => resolvePrivateWebsiteAdapterConfiguration({ ...railwayHosted, HOST: "192.168.1.1" }));
  assert.throws(() => resolvePrivateWebsiteAdapterConfiguration({ ...railwayHosted, HOST: undefined }));
  assert.throws(() => resolvePrivateWebsiteAdapterConfiguration({ ...railwayHosted, RIO_PRIVATE_API_BASE_URL: "http://example.com:9001" }));
  assert.throws(() => resolvePrivateWebsiteAdapterConfiguration({ ...railwayHosted, RIO_PRIVATE_API_BASE_URL: "https://rio-registration.railway.internal:9001" }));
  assert.throws(() => resolvePrivateWebsiteAdapterConfiguration({ ...railwayHosted, RIO_PRIVATE_WEBSITE_GATEWAY_TOKEN_FILE: gatewayTokenFile }));
  assert.throws(() => resolvePrivateWebsiteAdapterConfiguration({ ...railwayHosted, RIO_PRIVATE_WEBSITE_RETURNING_KEY_FILE: returningKeyFile }));
  for (const RIO_PRIVATE_WEBSITE_GATEWAY_ORIGIN of ["https://127.0.0.1", "https://13.239.85.157", "https://13.239.85.156:443", "http://13.239.85.156"]) {
    assert.throws(() => resolvePrivateWebsiteAdapterConfiguration({ ...hosted, RIO_PRIVATE_WEBSITE_GATEWAY_ORIGIN }));
  }
  assert.throws(() => resolvePrivateWebsiteAdapterConfiguration({ ...hosted, RIO_PRIVATE_WEBSITE_HTTPS_ORIGIN: "https://13.239.85.156" }));

  for (const overrides of [
    { ENABLE_PRIVATE_WEBSITE_ADAPTER: "false" },
    { ENABLE_PRIVATE_WEBSITE_ADAPTER: undefined },
    { RIO_PRIVATE_ADAPTER_PORT: "4000" },
    { RIO_PRIVATE_ADAPTER_PORT: "4001" },
    { RIO_PRIVATE_ADAPTER_PORT: "4401" },
    { RIO_PRIVATE_ADAPTER_PORT: "0" },
    { RIO_PRIVATE_API_BASE_URL: "https://127.0.0.1:4401" },
    { RIO_PRIVATE_API_BASE_URL: "http://example.com:4401" },
    { RIO_PRIVATE_API_ORIGIN: "https://example.com" },
    { RIO_PRIVATE_WEBSITE_HTTPS_ORIGIN: "https://registration.example.invalid" },
    { RIO_PRIVATE_WEBSITE_INDIAN_MOBILES: "true" },
    { ...workflow, RIO_PRIVATE_WEBSITE_HTTPS_ORIGIN: "http://registration.example.invalid" },
    { ...workflow, RIO_PRIVATE_WEBSITE_HTTPS_ORIGIN: "https://registration.example.invalid/path" },
    { RIO_PRIVATE_OPERATOR_TOKEN: "not-valid-token" },
    { RIO_PRIVATE_OPERATOR_TOKEN: token, RIO_PRIVATE_OPERATOR_TOKEN_FILE: tokenFile },
    { RIO_PRIVATE_OPERATOR_TOKEN: undefined },
    { RIO_PRIVATE_WEBSITE_STATIC_DIR: join(dir, "missing") },
  ]) {
    assert.throws(() => resolvePrivateWebsiteAdapterConfiguration({ ...valid, ...overrides }));
  }
});

test("adapter enforces same-origin security, keeps tokens server-side, and supports safe retry without duplicate registration", async (t) => {
  const staticDir = await mkdtemp(join(tmpdir(), "rio-adapter-static-"));
  t.after(() => rm(staticDir, { recursive: true, force: true }));
  await writeFile(join(staticDir, "index.html"), "<!doctype html><html><body>RIO Static Form</body></html>");
  await writeFile(join(staticDir, ".secret"), "hidden");
  await mkdir(join(staticDir, "assets"));
  await writeFile(join(staticDir, "assets", "app.js"), "console.log('static');");

  const upstreamOrigin = "http://127.0.0.1:4401";
  const roundId = randomUUID();
  let expiresAt = Date.now() + 60_000;
  let registrations = 0;
  const participants = new Map();
  const submissionsStore = new Map();
  const objects = new Map();
  let failNextVerification = false;

  const pngA = await sharp({ create: { width: 48, height: 48, channels: 3, background: "#303573" } }).png().toBuffer();
  const pngB = await sharp({ create: { width: 48, height: 48, channels: 3, background: "#456955" } }).png().toBuffer();
  const jpegA = await sharp({ create: { width: 48, height: 48, channels: 3, background: "#94522d" } }).jpeg().toBuffer();

  const mockParticipants = {
    async create({ data }) {
      if (participants.has(data.whatsapp)) {
        throw new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
          code: "P2002",
          clientVersion: "7.10.1",
        });
      }
      registrations++;
      const row = { id: randomUUID(), publicId: `RIO${String(participants.size + 1).padStart(3, "0")}`, ...data };
      participants.set(data.whatsapp, row);
      participants.set(row.publicId, row);
      return { publicId: row.publicId };
    },
    async findFirst({ where }) {
      return participants.get(where.whatsapp ?? where.publicId) ?? null;
    },
  };

  // Use a lightweight upstream Express handler matching private-registration-server + privatePhotoRoutes
  const fakeSubmissions = {
    async checkParticipant(publicId) {
      if (!participants.has(publicId)) {
        const { PrivatePhotoError } = await import("../src/private-photo-submissions.ts");
        throw new PrivatePhotoError(404, "FIXTURE_NOT_FOUND");
      }
      return participants.get(publicId).id;
    },
    async submit(participantRef, requestId, photos) {
      const { PrivatePhotoError } = await import("../src/private-photo-submissions.ts");
      if (!participants.has(participantRef)) throw new PrivatePhotoError(404, "FIXTURE_NOT_FOUND");
      const publicId = `RIO-DEMO-${requestId}`;
      const existing = submissionsStore.get(publicId);
      if (existing?.status === "SUBMITTED") return { publicId, created: false };

      const mainPhoto = photos.find((p) => p.kind === "MAIN");
      for (const entry of submissionsStore.values()) {
        if (entry.participantRef === participantRef && entry.status === "SUBMITTED" &&
            entry.mainSha === mainPhoto.sha256 && entry.publicId !== publicId) {
          throw new PrivatePhotoError(409, "DUPLICATE_KOLAM");
        }
      }
      const submittedCount = [...submissionsStore.values()].filter(
        (entry) => entry.participantRef === participantRef && entry.status === "SUBMITTED",
      ).length;
      if (submittedCount >= 2 && !existing) throw new PrivatePhotoError(409, "WEEKLY_LIMIT_REACHED");

      submissionsStore.set(publicId, {
        publicId,
        participantRef,
        status: "RESERVED",
        mainSha: mainPhoto.sha256,
      });

      if (failNextVerification) {
        failNextVerification = false;
        throw new PrivatePhotoError(503, "UPLOAD_UNAVAILABLE");
      }

      for (const photo of photos) {
        objects.set(`${publicId}/${photo.kind}`, photo);
      }
      submissionsStore.set(publicId, {
        publicId,
        participantRef,
        status: "SUBMITTED",
        mainSha: mainPhoto.sha256,
      });
      return { publicId, created: true };
    },
    async reconcileExpired() { return 0; },
  };

  const upstreamApp = createPrivateRegistrationApp(
    mockParticipants,
    { token, fixtures: new Set([fixture.whatsapp, "+12025550101"]), expiresAt },
    () => Date.now(),
    privatePhotoRoutes(fakeSubmissions, { token, roundId, expiresAt, origin: upstreamOrigin, now: Date.now, personDetector: async () => "present" }),
  );
  const upstream = await listen(t, upstreamApp);

  const adapter = createPrivateWebsiteAdapterApp({
    upstreamBaseUrl: upstream.origin,
    upstreamOrigin,
    operatorToken: token,
    staticDir,
  });
  const local = await listen(t, adapter.app);
  adapter.setListeningPort(local.port);

  // Static serving & security headers
  const indexRes = await fetch(`${local.origin}/`);
  assert.equal(indexRes.status, 200);
  assert.equal(indexRes.headers.get("x-content-type-options"), "nosniff");
  assert.equal(indexRes.headers.get("referrer-policy"), "no-referrer");
  assert.equal(indexRes.headers.get("x-frame-options"), "DENY");
  const indexHtml = await indexRes.text();
  assert.ok(!indexHtml.includes(token));
  assert.equal((await fetch(`${local.origin}/.secret`)).status, 404);
  assert.equal((await fetch(`${local.origin}/api/unknown`)).status, 404);

  // Status endpoint and cross-site blocks
  const statusRes = await fetch(`${local.origin}/api/private-test/status`);
  assert.equal(statusRes.status, 200);
  assert.equal(statusRes.headers.get("cache-control"), "no-store");
  assert.equal(statusRes.headers.get("access-control-allow-origin"), null);
  assert.deepEqual(await statusRes.json(), { enabled: true });

  assert.equal((await fetch(`${local.origin}/api/private-test/status`, {
    headers: { "Sec-Fetch-Site": "cross-site" },
  })).status, 403);

  assert.equal((await fetch(`${local.origin}/api/private-test/registrations`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "http://evil.example" },
    body: JSON.stringify(fixture),
  })).status, 403);

  // Non-fixture synthetic rejection
  const nonFixture = await fetch(`${local.origin}/api/private-test/registrations`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: local.origin },
    body: JSON.stringify({ ...fixture, fullName: "Wrong Name" }),
  });
  assert.equal(nonFixture.status, 422);
  assert.equal((await nonFixture.json()).code, "SYNTHETIC_FIXTURE_REQUIRED");
  assert.equal(registrations, 0);

  // Valid registration via adapter
  const regRes = await fetch(`${local.origin}/api/private-test/registrations`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: local.origin },
    body: JSON.stringify(fixture),
  });
  assert.equal(regRes.status, 201);
  const { publicId } = await regRes.json();
  assert.equal(publicId, "RIO001");
  assert.equal(registrations, 1);

  const dupReg = await fetch(`${local.origin}/api/private-test/registrations`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: local.origin },
    body: JSON.stringify(fixture),
  });
  assert.equal(dupReg.status, 409);
  assert.equal((await dupReg.json()).code, "ALREADY_REGISTERED");
  assert.equal(registrations, 1);

  function buildPhotoForm({ main = pngA, mainType = "image/png", verification = jpegA, verType = "image/jpeg", ref = publicId } = {}) {
    const fd = new FormData();
    if (ref !== null) fd.append("publicId", ref);
    if (main !== null) fd.append("kolam", new Blob([main], { type: mainType }), "kolam.png");
    if (verification !== null) fd.append("verification", new Blob([verification], { type: verType }), "verification.jpg");
    return fd;
  }

  // Input validation on submission endpoint
  assert.equal((await fetch(`${local.origin}/api/private-test/submissions`, {
    method: "POST",
    headers: { Origin: local.origin },
    body: buildPhotoForm(),
  })).status, 400);

  assert.equal((await fetch(`${local.origin}/api/private-test/submissions`, {
    method: "POST",
    headers: { Origin: local.origin, "Idempotency-Key": randomUUID() },
    body: buildPhotoForm({ verification: null }),
  })).status, 400);

  assert.equal((await fetch(`${local.origin}/api/private-test/submissions`, {
    method: "POST",
    headers: { Origin: local.origin, "Idempotency-Key": randomUUID() },
    body: buildPhotoForm({ ref: null }),
  })).status, 400);

  assert.equal((await fetch(`${local.origin}/api/private-test/submissions`, {
    method: "POST",
    headers: { Origin: local.origin, "Idempotency-Key": randomUUID() },
    body: buildPhotoForm({ mainType: "image/gif" }),
  })).status, 415);

  assert.equal((await fetch(`${local.origin}/api/private-test/submissions`, {
    method: "POST",
    headers: { Origin: local.origin, "Idempotency-Key": randomUUID() },
    body: buildPhotoForm({ main: pngA.subarray(0, 32) }),
  })).status, 422);

  // Simulated 503 failure on first photo upload, followed by safe retry with SAME Idempotency-Key (no re-registration)
  const retryKey = randomUUID();
  failNextVerification = true;
  const failedUpload = await fetch(`${local.origin}/api/private-test/submissions`, {
    method: "POST",
    headers: { Origin: local.origin, "Idempotency-Key": retryKey },
    body: buildPhotoForm(),
  });
  assert.equal(failedUpload.status, 503);
  const failedPayload = await failedUpload.json();
  assert.equal(failedPayload.code, "UPLOAD_UNAVAILABLE");

  const retriedUpload = await fetch(`${local.origin}/api/private-test/submissions`, {
    method: "POST",
    headers: { Origin: local.origin, "Idempotency-Key": retryKey },
    body: buildPhotoForm(),
  });
  assert.equal(retriedUpload.status, 201);
  const uploadResult = await retriedUpload.json();
  assert.equal(uploadResult.publicId, `RIO-DEMO-${retryKey}`);
  assert.equal(uploadResult.participantPublicId, publicId);
  assert.equal(registrations, 1);

  // Duplicate Kolam rejected
  const dupKolam = await fetch(`${local.origin}/api/private-test/submissions`, {
    method: "POST",
    headers: { Origin: local.origin, "Idempotency-Key": randomUUID() },
    body: buildPhotoForm(),
  });
  assert.equal(dupKolam.status, 409);
  assert.equal((await dupKolam.json()).code, "DUPLICATE_KOLAM");

  // Second valid submission succeeds, third hits weekly limit
  const secondSub = await fetch(`${local.origin}/api/private-test/submissions`, {
    method: "POST",
    headers: { Origin: local.origin, "Idempotency-Key": randomUUID() },
    body: buildPhotoForm({ main: pngB }),
  });
  assert.equal(secondSub.status, 201);
  assert.equal(registrations, 1);
});

const pgBin = process.env.RIO_PRIVATE_TEST_PG_BIN;
test("adapter completes end-to-end registration, partial failure retry, and RDS metadata persistence on disposable PostgreSQL 17", {
  skip: pgBin ? false : "Set RIO_PRIVATE_TEST_PG_BIN to the local PostgreSQL 17 bin directory",
  timeout: 60_000,
}, async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "rio-adapter-pg-"));
  const data = join(directory, "data");
  const staticDir = join(directory, "static");
  await mkdir(staticDir);
  await writeFile(join(staticDir, "index.html"), "<!doctype html><html><body>ok</body></html>");
  const passwordFile = join(directory, "bootstrap-password");
  const password = randomBytes(32).toString("hex");
  const role = "rio_private_photo_test";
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
      assert.ok(directory.includes(`${sep}rio-adapter-pg-`));
      await rm(directory, { force: true, recursive: true });
    }
  });

  const reservation = createServer().listen(0, "127.0.0.1");
  await once(reservation, "listening");
  const { port: pgPort } = reservation.address();
  await new Promise((resolve) => reservation.close(resolve));
  await writeFile(passwordFile, password, { mode: 0o600 });
  run("initdb", ["-D", data, "-U", "rio_test_owner", "-A", "scram-sha-256", "--pwfile", passwordFile, "--no-locale"]);
  run("pg_ctl", ["-D", data, "-l", join(directory, "server.log"), "-o", `-h 127.0.0.1 -p ${pgPort}`, "-w", "start"], "ignore");
  started = true;

  const target = { host: "127.0.0.1", port: pgPort, database: "postgres", password, ssl: false, options: "-c search_path=public" };
  admin = new pg.Client({ ...target, user: "rio_test_owner" });
  await admin.connect();
  await admin.query(await readFile(new URL("../prisma/migrations/20261202000000_initial_core/migration.sql", import.meta.url), "utf8"));
  await admin.query(`
    CREATE ROLE ${role} LOGIN PASSWORD '${password}';
    GRANT CONNECT ON DATABASE postgres TO ${role};
    GRANT USAGE ON SCHEMA public TO ${role};
    GRANT SELECT (id, public_id, whatsapp, name, relation_name, age, email, locality, address) ON public.participants TO ${role};
    GRANT INSERT (id, public_id, whatsapp, name, relation_name, age, email, locality, address, consent_at, created_at, updated_at)
      ON public.participants TO ${role};
    GRANT SELECT (id, number, status, opens_at, closes_at) ON public.rounds TO ${role};
    GRANT SELECT (id, public_id, participant_id, round_id, slot, status, reservation_expires_at) ON public.submissions TO ${role};
    GRANT INSERT (id, public_id, participant_id, round_id, slot, status, reservation_expires_at, created_at, updated_at)
      ON public.submissions TO ${role};
    GRANT UPDATE (status, reservation_expires_at, submitted_at, updated_at), DELETE ON public.submissions TO ${role};
    GRANT SELECT (id, submission_id, kind, object_key, content_type, size_bytes) ON public.submission_images TO ${role};
    GRANT INSERT (id, submission_id, kind, object_key, content_type, size_bytes, created_at, updated_at), DELETE
      ON public.submission_images TO ${role};
  `);

  const legacyParticipantUuid = randomUUID();
  const legacyReference = `RIO-${randomUUID()}`;
  const legacyMobile = "+916000000017";
  const historicRound = randomUUID();
  const historicSubmission = randomUUID();
  const historicImage = randomUUID();
  const historicKey = `private-photo-tests/${historicRound}/${historicSubmission}/sample.png`;
  await admin.query(`INSERT INTO public.participants
    (id, public_id, whatsapp, name, relation_name, age, locality, address, consent_at, updated_at)
    VALUES ($1, $2, $3, 'Old fictional entry', 'Synthetic contact', 30, 'Test locality', 'Test address', now(), now())`,
  [legacyParticipantUuid, legacyReference, legacyMobile]);
  await admin.query(`INSERT INTO public.rounds (id, number, opens_at, closes_at, status, updated_at)
    VALUES ($1, 90, now() - interval '2 days', now() - interval '1 day', 'CLOSED', now())`, [historicRound]);
  await admin.query(`INSERT INTO public.submissions (id, public_id, participant_id, round_id, slot, status, submitted_at, updated_at)
    VALUES ($1, $2, $3, $4, 1, 'SUBMITTED', now() - interval '2 days', now())`,
  [historicSubmission, `RIO-DEMO-${historicSubmission}`, legacyParticipantUuid, historicRound]);
  await admin.query(`INSERT INTO public.submission_images (id, submission_id, kind, object_key, content_type, size_bytes, updated_at)
    VALUES ($1, $2, 'MAIN', $3, 'image/png', 42, now())`, [historicImage, historicSubmission, historicKey]);
  await admin.query(await readFile(new URL("../prisma/migrations/20261205000000_participant_registration_ids/migration.sql", import.meta.url), "utf8"));
  const backfilled = await admin.query(`SELECT p.id, p.public_id, p.legacy_public_id, s.id AS submission_id, i.id AS image_id, i.object_key
    FROM public.participants p JOIN public.submissions s ON s.participant_id = p.id
    JOIN public.submission_images i ON i.submission_id = s.id WHERE p.id = $1`, [legacyParticipantUuid]);
  assert.deepEqual(backfilled.rows, [{ id: legacyParticipantUuid, public_id: "RIO001", legacy_public_id: legacyReference,
    submission_id: historicSubmission, image_id: historicImage, object_key: historicKey }]);

  const roundId = randomUUID();
  const nowMs = Date.now();
  await admin.query(
    `INSERT INTO public.rounds (id, number, opens_at, closes_at, status, updated_at)
     VALUES ($1, 1, $2, $3, 'OPEN', $2)`,
    [roundId, new Date(nowMs - 60_000), new Date(nowMs + 3_600_000)],
  );

  prisma = new PrismaClient({ adapter: new PrismaPg({ ...target, user: role, max: 4 }) });
  const fixtures = new Set([fixture.whatsapp]);
  const access = { token, fixtures, expiresAt: nowMs + 3_600_000 };
  const upstreamOrigin = "http://127.0.0.1:4401";
  const objects = new Map();
  let failVerification = true;

  const storage = {
    async put(key, photo) {
      if (failVerification && photo.kind === "VERIFICATION") {
        failVerification = false;
        throw new Error("Simulated transient storage outage");
      }
      objects.set(key, photo);
    },
    async remove(key) {
      objects.delete(key);
    },
  };

  const submissions = createPrivatePhotoSubmissions({
    prisma,
    storage,
    roundId,
    allowParticipant: ({ whatsapp }) => fixtures.has(whatsapp),
  });
  const backendApp = createPrivateRegistrationApp(
    prisma.participant,
    access,
    Date.now,
    privatePhotoRoutes(submissions, { ...access, roundId, origin: upstreamOrigin, now: Date.now, personDetector: async () => "present" }),
  );
  const backend = await listen(t, backendApp);

  const adapter = createPrivateWebsiteAdapterApp({
    upstreamBaseUrl: backend.origin,
    upstreamOrigin,
    operatorToken: token,
    staticDir,
  });
  const local = await listen(t, adapter.app);
  adapter.setListeningPort(local.port);

  const { relation: _legacyRelation, email: _legacyEmail, ...currentForm } = fixture;
  const regRes = await fetch(`${local.origin}/api/private-test/registrations`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: local.origin },
    body: JSON.stringify(currentForm),
  });
  assert.equal(regRes.status, 201);
  const { publicId } = await regRes.json();
  assert.equal(publicId, "RIO002");
  const participant = await prisma.participant.findUniqueOrThrow({ where: {publicId}, select: {relationName:true,email:true} });
  assert.deepEqual(participant,{relationName:"",email:null});

  const png = await sharp({ create: { width: 48, height: 48, channels: 3, background: "#303573" } }).png().toBuffer();
  const jpeg = await sharp({ create: { width: 48, height: 48, channels: 3, background: "#94522d" } }).jpeg().toBuffer();
  const makeForm = () => {
    const fd = new FormData();
    fd.append("publicId", publicId);
    fd.append("kolam", new Blob([png], { type: "image/png" }), "kolam.png");
    fd.append("verification", new Blob([jpeg], { type: "image/jpeg" }), "verification.jpg");
    return fd;
  };

  const retryKey = randomUUID();
  const firstAttempt = await fetch(`${local.origin}/api/private-test/submissions`, {
    method: "POST",
    headers: { Origin: local.origin, "Idempotency-Key": retryKey },
    body: makeForm(),
  });
  assert.equal(firstAttempt.status, 503, await firstAttempt.clone().text());
  assert.equal(objects.size, 1);

  const retryAttempt = await fetch(`${local.origin}/api/private-test/submissions`, {
    method: "POST",
    headers: { Origin: local.origin, "Idempotency-Key": retryKey },
    body: makeForm(),
  });
  assert.equal(retryAttempt.status, 201);
  const retryPayload = await retryAttempt.json();
  assert.equal(retryPayload.publicId, `RIO-DEMO-${retryKey}`);
  assert.equal(objects.size, 2);

  const participantRows = await admin.query("SELECT public_id, whatsapp FROM public.participants WHERE whatsapp=$1", [fixture.whatsapp]);
  assert.equal(participantRows.rowCount, 1);
  assert.equal(participantRows.rows[0].public_id, publicId);

  const imageRows = await admin.query(
    `SELECT s.status, s.public_id, i.kind, i.object_key, i.content_type, i.size_bytes
     FROM public.submissions s JOIN public.submission_images i ON i.submission_id = s.id
     WHERE s.public_id = $1 ORDER BY i.kind`, [retryPayload.publicId],
  );
  assert.equal(imageRows.rowCount, 2);
  for (const row of imageRows.rows) {
    assert.equal(row.status, "SUBMITTED");
    assert.equal(row.public_id, retryPayload.publicId);
    assert.ok(objects.has(row.object_key));
  }

  await t.test("private Indian mobile workflow verifies identity and renews two completed-entry slots by round", async (memberTest) => {
    const roundTwo = randomUUID();
    const roundThree = randomUUID();
    const boundary = nowMs + 120_000;
    await admin.query("UPDATE public.rounds SET closes_at=$2 WHERE id=$1", [roundId, new Date(boundary)]);
    await admin.query(`INSERT INTO public.rounds (id, number, opens_at, closes_at, status, updated_at)
      VALUES ($1, 2, $3, $4, 'PLANNED', $3), ($2, 3, $4, $5, 'PLANNED', $3)`,
    [roundTwo, roundThree, new Date(boundary), new Date(boundary + 120_000), new Date(boundary + 240_000)]);
    let instant = nowMs;
    const clock = () => instant;
    const openRound = privateCompetitionRound(prisma, [roundId, roundTwo, roundThree], (id) =>
      createPrivatePhotoSubmissions({ prisma, storage, roundId: id, now: clock, allowParticipant: () => true, scheduled: true }), clock, true);
    const routes = privatePhotoRoutes(undefined, { token, expiresAt: Infinity, origin: upstreamOrigin, now: clock, openRound, indianMobiles: true, privateMemberLookup: true, personDetector: async () => "present" });
    await admin.query(await readFile(new URL("../prisma/migrations/20261205010000_judging/migration.sql", import.meta.url), "utf8"));
    await admin.query(await readFile(new URL("../prisma/migrations/20261207000000_weighted_judge_score_precision/migration.sql", import.meta.url), "utf8"));
    await admin.query(await readFile(new URL("../prisma/migrations/20261207010000_weekly_publication/migration.sql", import.meta.url), "utf8"));
    await admin.query(await readFile(new URL("../prisma/migrations/20261207020000_demo_recovery_and_score_review/migration.sql", import.meta.url), "utf8"));
    await admin.query(await readFile(new URL("../prisma/migrations/20261207030000_demo_review_safeguards/migration.sql", import.meta.url), "utf8"));
    await admin.query(await readFile(new URL("../prisma/migrations/20261209000000_photo_match_review/migration.sql", import.meta.url), "utf8"));
    await admin.query(`GRANT SELECT ON public.published_weekly_results TO ${role};
      GRANT SELECT (sha256,perceptual_hash,filename_hash), UPDATE (filename_hash) ON public.submission_images TO ${role};
      GRANT SELECT (photo_check_status), UPDATE (photo_check_status) ON public.submissions TO ${role};
      GRANT SELECT, INSERT, UPDATE ON public.photo_matches TO ${role};
      GRANT EXECUTE ON FUNCTION public.check_submission_photos(uuid) TO ${role}`);

    await admin.query("GRANT INSERT (sha256,perceptual_hash) ON public.submission_images TO rio_private_photo_test");
    const workflowBackend = await listen(memberTest, createPrivateRegistrationApp(
      prisma.participant, { ...access, expiresAt: Infinity, flexibleSynthetic: true, indianMobiles: true }, clock, routes, participantResults(prisma, true)));
    const workflowAdapter = createPrivateWebsiteAdapterApp({
      upstreamBaseUrl: workflowBackend.origin, upstreamOrigin, operatorToken: token, staticDir, participantWorkflow: true, indianMobiles: true,
    });
    const workflow = await listen(memberTest, workflowAdapter.app);
    workflowAdapter.setListeningPort(workflow.port);
    const phone = "6000000018";
    const register = (overrides) => json("registrations", { ...fixture, age: 18, whatsapp: phone, ...overrides });
    function json(path, body) {
      return fetch(`${workflow.origin}/api/private-test/${path}`, {
        method: "POST", headers: { Origin: workflow.origin, "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
    }
    const lookup = async (returningCode) => {
      const result = await json("member-status", { whatsapp: "+91 60000 00018", returningCode });
      assert.equal(result.status, 200);
      return result.json();
    };
    assert.deepEqual(await lookup(), { registered: false, remaining: 2, week: 1 });
    assert.equal((await register({ age: 17 })).status, 422);
    assert.equal((await register({ age: 61 })).status, 422);
    assert.equal((await register({ fullName: "" })).status, 422);
    assert.equal((await register({ whatsapp: "not-a-phone" })).status, 422);
    assert.equal((await register({ whatsapp: "+12025550118" })).status, 422);
    assert.equal((await json("member-status", { whatsapp: "+91 50000 00018" })).status, 422);
    const registered = await register({});
    assert.equal(registered.status, 201);
    const member = await registered.json();
    assert.equal((await register({ age: 60, whatsapp: "+916000000160" })).status, 201);
    assert.equal((await register({ whatsapp: "+91 60000 00018" })).status, 409);
    assert.deepEqual(await lookup(), { registered: false, remaining: 2, week: 1 });
    assert.deepEqual(await lookup(member.returningCode), { registered: true, publicId: member.publicId, remaining: 2, week: 1 });
    assert.equal((await json("member-status", { whatsapp: "6000000160", returningCode: member.returningCode })).status, 401);
    assert.equal((await json("updates", { whatsapp: phone })).status, 401);
    assert.equal((await json("certificate", { whatsapp: "6000000160", returningCode: member.returningCode, week: 1 })).status, 401);
    const deadline = await fetch(workflowBackend.origin + "/api/private-photo-submissions/grants", {
      method: "POST", headers: { Authorization: `Bearer ${token}`, Origin: upstreamOrigin, "Content-Type": "application/json" },
      body: JSON.stringify({ publicId: member.publicId }),
    });
    assert.equal(Number((await deadline.json()).uploadGrant.split(".")[2]), boundary);
    const updates = await json("updates", { whatsapp: phone, returningCode: member.returningCode });
    assert.equal(updates.status, 200);
    assert.deepEqual(await updates.json(), { registered: true, submissions: 0, weeks: [] });
    const codeSecret = createHmac("sha256", token).update("RIO fictional participant returning proof").digest();
    const legacyCode = `${legacyReference}.${createHmac("sha256", codeSecret).update(`${legacyReference}:${legacyMobile}`).digest("base64url")}`;
    const migrated = await json("member-status", { whatsapp: legacyMobile, returningCode: legacyCode });
    assert.equal(migrated.status, 200);
    assert.deepEqual(await migrated.json(), { registered: true, publicId: "RIO001", remaining: 2, week: 1 });
    assert.equal((await json("member-status", { whatsapp: phone, returningCode: legacyCode })).status, 401);
    const alternate = await sharp({ create: { width: 48, height: 48, channels: 3, background: "#554290" } }).png().toBuffer();
    function submit(code, second = true, key = randomUUID(), main = png) {
      const form = makeForm();
      form.set("publicId", member.publicId);
      form.set("kolam", new Blob([main], { type: "image/png" }), "kolam.png");
      if (!second) form.delete("verification");
      return fetch(`${workflow.origin}/api/private-test/submissions`, {
        method: "POST", body: form,
        headers: { Origin: workflow.origin, "Idempotency-Key": key,
          "X-RIO-Participant-Mobile": phone, ...(code ? { "X-RIO-Participant-Code": code } : {}) },
      });
    }
    assert.equal((await submit()).status, 401);
    assert.equal((await submit(member.returningCode, false)).status, 400);
    failVerification = true;
    const failedKey = randomUUID();
    assert.equal((await submit(member.returningCode, true, failedKey)).status, 503);
    assert.equal((await lookup(member.returningCode)).remaining, 2);
    const first = await submit(member.returningCode, true, failedKey);
    assert.equal(first.status, 201);
    const firstReceipt = await first.json();
    assert.equal(firstReceipt.remaining, 1);
    assert.equal(firstReceipt.submissionId, `${member.publicId}-W1-01`);
    const replay = await submit(member.returningCode, true, failedKey);
    assert.equal(replay.status, 200);
    assert.equal((await replay.json()).submissionId, firstReceipt.submissionId);
    const second = await submit(member.returningCode, true, randomUUID(), alternate);
    assert.equal(second.status, 201);
    const secondReceipt = await second.json();
    assert.equal(secondReceipt.remaining, 0);
    assert.equal(secondReceipt.submissionId, `${member.publicId}-W1-02`);
    assert.equal((await submit(member.returningCode)).status, 409);
    instant = boundary;
    assert.deepEqual(await lookup(member.returningCode), { registered: true, publicId: member.publicId, remaining: 2, week: 2 });
    const next = await submit(member.returningCode);
    assert.equal(next.status, 201);
    const nextReceipt = await next.json();
    assert.equal(nextReceipt.week, 2);
    assert.equal(nextReceipt.submissionId, `${member.publicId}-W2-01`);
    const submitAsMigrated = (reference) => {
      const form = makeForm();
      form.set("publicId", reference);
      return fetch(`${workflow.origin}/api/private-test/submissions`, {
        method: "POST", body: form,
        headers: { Origin: workflow.origin, "Idempotency-Key": randomUUID(),
          "X-RIO-Participant-Mobile": legacyMobile, "X-RIO-Participant-Code": legacyCode },
      });
    };
    assert.equal((await submitAsMigrated(member.publicId)).status, 401);
    const legacyUpload = await submitAsMigrated("RIO001");
    assert.equal(legacyUpload.status, 201);
    assert.equal((await legacyUpload.json()).participantPublicId, "RIO001");
    const rows = await admin.query(`SELECT r.number, count(DISTINCT s.id)::int AS completed, count(i.id)::int AS images
      FROM public.participants p JOIN public.submissions s ON s.participant_id=p.id
      JOIN public.rounds r ON s.round_id=r.id JOIN public.submission_images i ON i.submission_id=s.id
      WHERE p.public_id=$1 AND s.status='SUBMITTED' GROUP BY r.number ORDER BY r.number`, [member.publicId]);
    assert.deepEqual(rows.rows, [{ number: 1, completed: 2, images: 4 }, { number: 2, completed: 1, images: 2 }]);
    assert.ok((await admin.query("SELECT 1 FROM public.submission_images WHERE length(sha256)=64 AND length(perceptual_hash)=16")).rowCount >= 6);
    instant = boundary + 120_000;
    assert.deepEqual(await lookup(member.returningCode), { registered: true, publicId: member.publicId, remaining: 2, week: 3 });
    const third = await submit(member.returningCode);
    assert.equal(third.status, 201);
    assert.equal((await third.json()).submissionId, `${member.publicId}-W3-01`);
    const evidence = await admin.query(`SELECT m.*,a.kind=b.kind AS "sameKind",
      sa.round_id<>sb.round_id AS "crossWeek"
      FROM public.photo_matches m JOIN public.submission_images a ON a.id=m.first_image_id
      JOIN public.submission_images b ON b.id=m.second_image_id
      JOIN public.submissions sa ON a.submission_id=sa.id JOIN public.submissions sb ON b.submission_id=sb.id`);
    assert.ok(evidence.rows.some(match => match.crossWeek && match.exact && match.sameKind));
    assert.ok(evidence.rows.some(match => match.filename && !match.exact));
    const completed = (await admin.query("SELECT id FROM public.submissions WHERE photo_check_status='COMPLETE' LIMIT 1")).rows[0];
    await admin.query("SELECT public.check_submission_photos($1)", [completed.id]);
    assert.equal((await admin.query("SELECT count(*)::int AS total FROM public.photo_matches")).rows[0].total, evidence.rowCount);

    const reviewDb = new PrismaClient({ adapter: new PrismaPg({ ...target, user: "rio_test_owner" }) });
    memberTest.after(() => reviewDb.$disconnect());
    const origin = "http://127.0.0.1:3001";
    const password = randomBytes(24).toString("hex");
    const account = await createAdminAccount("admin@example.invalid", password);
    const review = await listen(memberTest, createAdminApp({ db: reviewDb, judging: reviewDb, origin, account,
      demoDeadline: Date.now() + 600_000, reviewSafeguards: true, resultsPolicy: { count: 1, repeatWinners: "allow", publish: true, certificates: "winners" } }));
    let cookie;
    async function staff(path, body) {
      return fetch(review.origin + "/api/admin" + path, {
        headers: { origin, cookie: cookie ?? "", "Content-Type": "application/json" },
        ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
      });
    }
    async function signIn(path, email) {
      const response = await staff(path, { email, password });
      assert.equal(response.status, 200);
      return response.headers.get("set-cookie").split(";")[0];
    }
    const adminCookie = await signIn("/auth/login", account.email);
    cookie = adminCookie;
    const judgeEmail = "judge@example.invalid";
    const judge = await (await staff("/judges", { name: "Fixture Judge", email: judgeEmail, password, confirmPassword: password, active: true })).json();
    const entryPath = week => "/judging/entries/" + member.publicId + "-W" + week + "-01";
    for (const week of [1, 2, 3]) assert.equal((await staff("/judging/weeks/" + week, { judgeIds: [judge.id] })).status, 204);
    assert.equal((await staff(entryPath(1) + "/correction", {})).status, 403);
    const mark = (points, version) => ({ scale: "weighted-tenths-v1", marks: Object.fromEntries(
      ["creativity","precision","symmetry","skill","appeal"].map(key=>[key,points])), comments: "", finalize: true, version,
      reason: "Reviewed the image again" });
    assert.equal((await staff(entryPath(1), mark(80, 0))).status, 403);
    cookie = undefined;
    cookie = await signIn("/auth/judge-login", judgeEmail);
    const judgeCookie = cookie;
    for (const week of [1, 2, 3]) {
      assert.equal((await staff(entryPath(week), mark(80, 0))).status, 200);
      assert.equal((await staff(entryPath(week), mark(90, 1))).status, 200);
      assert.equal((await staff(entryPath(week), mark(70, 1))).status, 409);
      const read = await (await staff(entryPath(week))).json();
      assert.equal(read.mine.total, 9);
      assert.equal(read.canEditFinalized, true);
    }
    const detailPath = "/submissions/" + member.publicId + "-W2-01";
    const judgeDetail = await (await staff(detailPath)).json();
    cookie = adminCookie;
    const adminDetail = await (await staff(detailPath)).json();
    assert.deepEqual(judgeDetail.photoMatches, adminDetail.photoMatches);
    assert.ok(judgeDetail.photoMatches.some(match => match.week !== 2 && match.exact));
    assert.ok((await admin.query("SELECT 1 FROM public.judge_score_revisions WHERE reason IS NOT NULL")).rowCount >= 3);

    const snapshot = [{ submissionId: member.publicId + "-W3-01", participantId: member.publicId, rank: 1 }];
    await admin.query(`INSERT INTO public.weekly_publications (round_id,version,state,winners,resolution,approved_by,published_at)
      VALUES ($1,1,'PUBLISHED',$2::jsonb,'','admin@example.invalid',now())`, [roundThree, JSON.stringify(snapshot)]);
    cookie = judgeCookie;
    assert.equal((await staff(entryPath(3), mark(75, 2))).status, 200);
    assert.deepEqual((await admin.query("SELECT winners FROM public.published_weekly_results WHERE round_id=$1", [roundThree])).rows[0].winners, snapshot);
    assert.equal((await admin.query("SELECT state FROM public.weekly_publication_amendments WHERE round_id=$1", [roundThree])).rows[0].state, "DRAFT");
    await admin.query("UPDATE public.rounds SET status='CLOSED' WHERE id=$1", [roundThree]);
    assert.equal((await json("member-status", { whatsapp: phone, returningCode: member.returningCode })).status, 409);
  });
});

test("adapter works with flexible demo mode for varied fictional participant details while enforcing weekly limits and fictional WhatsApp range", async (t) => {
  const staticDir = await mkdtemp(join(tmpdir(), "rio-adapter-flex-"));
  t.after(() => rm(staticDir, { recursive: true, force: true }));
  await writeFile(join(staticDir, "index.html"), "<!doctype html><html><body>ok</body></html>");

  const upstreamOrigin = "http://127.0.0.1:4401";
  const roundId = randomUUID();
  const expiresAt = Date.now() + 60_000;
  const participants = new Map();
  const submissionsStore = new Map();
  const png1 = await sharp({ create: { width: 48, height: 48, channels: 3, background: "#303573" } }).png().toBuffer();
  const png2 = await sharp({ create: { width: 48, height: 48, channels: 3, background: "#456955" } }).png().toBuffer();
  const png3 = await sharp({ create: { width: 48, height: 48, channels: 3, background: "#66537c" } }).png().toBuffer();
  const jpeg = await sharp({ create: { width: 48, height: 48, channels: 3, background: "#94522d" } }).jpeg().toBuffer();

  const mockParticipants = {
    async create({ data }) {
      if (participants.has(data.whatsapp)) {
        throw new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
          code: "P2002",
          clientVersion: "7.10.1",
        });
      }
      const row = { id: randomUUID(), publicId: `RIO${String(participants.size + 1).padStart(3, "0")}`, ...data };
      participants.set(data.whatsapp, row);
      participants.set(row.publicId, row);
      return { publicId: row.publicId };
    },
    async findFirst({ where }) {
      return participants.get(where.whatsapp ?? where.publicId) ?? null;
    },
  };

  const fakeSubmissions = {
    async checkParticipant(publicId) {
      const p = participants.get(publicId);
      if (!p) {
        const { PrivatePhotoError } = await import("../src/private-photo-submissions.ts");
        throw new PrivatePhotoError(404, "FIXTURE_NOT_FOUND");
      }
      return p.id;
    },
    async submit(participantRef, requestId, photos) {
      const { PrivatePhotoError } = await import("../src/private-photo-submissions.ts");
      const publicId = `RIO-DEMO-${requestId}`;
      const mainPhoto = photos.find((p) => p.kind === "MAIN");
      for (const entry of submissionsStore.values()) {
        if (entry.participantRef === participantRef && entry.mainSha === mainPhoto.sha256) {
          throw new PrivatePhotoError(409, "DUPLICATE_KOLAM");
        }
      }
      const count = [...submissionsStore.values()].filter((e) => e.participantRef === participantRef).length;
      if (count >= 2) throw new PrivatePhotoError(409, "WEEKLY_LIMIT_REACHED");
      submissionsStore.set(publicId, { publicId, participantRef, mainSha: mainPhoto.sha256 });
      return { publicId, created: true };
    },
    async reconcileExpired() { return 0; },
  };

  const upstreamApp = createPrivateRegistrationApp(
    mockParticipants,
    { token, fixtures: new Set(), expiresAt, flexibleSynthetic: true },
    () => Date.now(),
    privatePhotoRoutes(fakeSubmissions, { token, roundId, expiresAt, origin: upstreamOrigin, now: Date.now, personDetector: async () => "present" }),
  );
  const upstream = await listen(t, upstreamApp);

  const adapter = createPrivateWebsiteAdapterApp({
    upstreamBaseUrl: upstream.origin,
    upstreamOrigin,
    operatorToken: token,
    staticDir,
  });
  const local = await listen(t, adapter.app);
  adapter.setListeningPort(local.port);

  // Real number outside +120255501xx rejected
  const nonFictional = await fetch(`${local.origin}/api/private-test/registrations`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: local.origin },
    body: JSON.stringify({
      fullName: "Kavya Demo",
      relation: "Ramesh Demo",
      age: 27,
      whatsapp: "+919876543210",
      locality: "Madurai South",
      address: "18 Fictional Colony",
      accepted: true,
      eligible: true,
    }),
  });
  assert.equal(nonFictional.status, 422);
  assert.equal((await nonFictional.json()).code, "SYNTHETIC_FIXTURE_REQUIRED");

  // Varied fictional details in +120255501xx accepted
  const regRes = await fetch(`${local.origin}/api/private-test/registrations`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: local.origin },
    body: JSON.stringify({
      fullName: "Kavya Demo",
      relation: "Ramesh Demo",
      age: 27,
      whatsapp: "+12025550173",
      email: "kavya.demo@example.com",
      locality: "Madurai South",
      address: "18 Fictional Colony",
      accepted: true,
      eligible: true,
    }),
  });
  assert.equal(regRes.status, 201);
  const { publicId } = await regRes.json();

  const submitWith = (mainBuf) => {
    const fd = new FormData();
    fd.append("publicId", publicId);
    fd.append("kolam", new Blob([mainBuf], { type: "image/png" }), "kolam.png");
    fd.append("verification", new Blob([jpeg], { type: "image/jpeg" }), "verif.jpg");
    return fetch(`${local.origin}/api/private-test/submissions`, {
      method: "POST",
      headers: { Origin: local.origin, "Idempotency-Key": randomUUID() },
      body: fd,
    });
  };
  assert.equal((await submitWith(png1)).status, 201);
  assert.equal((await submitWith(png2)).status, 201);
  const third = await submitWith(png3);
  assert.equal(third.status, 409);
  assert.equal((await third.json()).code, "WEEKLY_LIMIT_REACHED");
});

test("real person validation rejects bypassed and identical uploads before storage", async (t) => {
  const demoPhoto = name => sharp(fileURLToPath(new URL("../../frontend/public/images/" + name, import.meta.url))).jpeg().toBuffer();
  const kolam = await demoPhoto("kolam-demonstration.webp");
  const person = await demoPhoto("kolam-with-participant-demonstration.webp");
  const roundId = randomUUID();
  const origin = "http://127.0.0.1:4401";
  const expiresAt = Date.now() + 600_000;
  let submissions = 0;
  const service = { checkParticipant: async () => {}, submit: async () => {
    submissions++;
    return { created: true, publicId: "fixture" };
  } };
  const api = await listen(t, createPrivateRegistrationApp(undefined,
    { token, fixtures: new Set(), expiresAt }, Date.now, privatePhotoRoutes(service, { token, expiresAt, origin, now: Date.now, roundId, maximumFileBytes:5*1024*1024 })));
  const headers = { Origin: origin, Authorization: `Bearer ${token}` };
  const check = (body, supplied = headers) => fetch(api.origin + "/api/private-photo-submissions/check-person", {
    method: "POST", headers: { ...supplied, "Content-Type": "image/jpeg" }, body,
  });
  assert.equal((await check(person, { Origin: origin })).status, 401);
  assert.equal((await check(person)).status, 204);
  assert.equal((await check(Buffer.alloc(5*1024*1024+1))).status,413);
  assert.equal((await (await check(kolam)).json()).code, "PERSON_NOT_DETECTED");
  const grant = await fetch(api.origin + "/api/private-photo-submissions/grants", {
    method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ publicId: "RIO001" }),
  });
  const { uploadGrant } = await grant.json();
  const submit = (first, second) => {
    const body = new FormData();
    body.set("kolam", new Blob([first], { type: "image/jpeg" }), "main.jpg");
    body.set("verification", new Blob([second], { type: "image/jpeg" }), "person.jpg");
    return fetch(api.origin + "/api/private-photo-submissions", { method: "POST", body,
      headers: { ...headers, "Idempotency-Key": randomUUID(), "X-RIO-Upload-Grant": uploadGrant } });
  };
  assert.equal((await (await submit(person, kolam)).json()).code, "PERSON_NOT_DETECTED");
  assert.equal((await (await submit(kolam, kolam)).json()).code, "IDENTICAL_PHOTOS");
  assert.equal((await submit(Buffer.alloc(5*1024*1024+1),person)).status,413);
  assert.equal(submissions, 0);
  assert.equal((await submit(kolam, person)).status, 201);
  assert.equal(submissions, 1);
  await assert.rejects(requirePerson(Buffer.alloc(0), async () => "uncertain"), { code: "PERSON_CHECK_INCONCLUSIVE" });
  await assert.rejects(requirePerson(Buffer.alloc(0), async () => { throw Error("fixture failure"); }), { code: "PERSON_CHECK_UNAVAILABLE" });
});

test("official adapter requires the authenticated official photo profile and never emits a demo deadline", async (t) => {
  const proxyToken = randomBytes(32).toString("hex");
  const returningKey = randomBytes(32).toString("base64url");
  let verified = false;
  const competitionId = randomUUID();
  const roundId = randomUUID();
  let registrationChecks = 0;
  const { app } = createPrivateWebsiteAdapterApp({
    host:"127.0.0.1",port:4300,adapterOrigin:"https://registration.example.test",
    upstreamBaseUrl:"http://127.0.0.1:4001",upstreamOrigin:"http://127.0.0.1:4401",
    operatorToken:token,staticDir:tmpdir(),participantWorkflow:true,indianMobiles:true,clientWorkflow:true,
    hosted:{ gatewayOrigin:"https://13.239.85.156",token:proxyToken,returningKey,recovery:true,official:true },
  },async (url,options) => {
    if (url === "http://127.0.0.1:4001/api/registrations") {
      assert.equal(options.headers["X-RIO-Competition"],competitionId);
      assert.equal(options.headers["X-RIO-Round"],roundId);
      registrationChecks++;
      return Response.json({code:"ROUND_CLOSED"},{status:409});
    }
    assert.equal(url,"http://127.0.0.1:4001/api/official-profile");
    assert.equal(options.headers.Authorization,"Bearer "+token);
    return Response.json(verified ? { official:true } : { clientWorkflow:true,expiresAt:Date.now()+60_000 });
  });
  const { origin } = await listen(t,app);
  const endpoint = origin+"/api/private-test/status";
  assert.equal((await fetch(endpoint)).status,401);
  const headers = { Authorization:"Bearer "+proxyToken };
  assert.equal((await fetch(endpoint,{ headers })).status,503);
  verified = true;
  const response = await fetch(endpoint,{ headers });
  assert.equal(response.status,200);
  const status = await response.json();
  assert.equal(status.official,true);
  assert.equal(status.demoDeadline,undefined);
  assert.equal(status.maxPhotoBytes,undefined);
  assert.match(status.uploadTicket,/^\d{13}\.[A-Za-z0-9_-]{43}$/);
  const closed = await fetch(origin+"/api/private-test/registrations",{
    method:"POST",headers:{...headers,Origin:"https://registration.example.test","Content-Type":"application/json"},
    body:JSON.stringify({...fixture,whatsapp:"+916000000160",competitionId,roundId}),
  });
  assert.equal(closed.status,409);
  assert.equal((await closed.json()).code,"ROUND_CLOSED");
  assert.equal(registrationChecks,1);
  const oversized = await fetch(origin+"/api/private-test/submissions?check=person",{
    method:"POST",headers:{ Origin:"https://registration.example.test","X-RIO-Demo-Ticket":status.uploadTicket,
      "Content-Type":"image/jpeg" },body:Buffer.alloc(5*1024*1024+1),
  });
  assert.equal(oversized.status,413);
  assert.match((await oversized.json()).message,/5 MB/);
});

test("adapter proxies GET /api/event/winners?workflow=1 to admin backend and fails safely", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "rio-adapter-winners-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const token = randomBytes(32).toString("base64url");
  const proxyToken = randomBytes(32).toString("hex");
  const returningKey = randomBytes(32).toString("base64url");
  const config = resolvePrivateWebsiteAdapterConfiguration({
    ENABLE_PRIVATE_WEBSITE_ADAPTER: "true",
    HOST: "0.0.0.0",
    PORT: "8080",
    RIO_PRIVATE_API_BASE_URL: "http://rio-registration.railway.internal:4001",
    RIO_PRIVATE_API_ORIGIN: "http://127.0.0.1:4401",
    RIO_ADMIN_API_BASE_URL: "http://admin-backend.railway.internal:8080",
    RIO_PRIVATE_OPERATOR_TOKEN: token,
    RIO_PRIVATE_WEBSITE_STATIC_DIR: dir,
    RIO_PRIVATE_WEBSITE_PARTICIPANT_WORKFLOW: "true",
    RIO_PRIVATE_WEBSITE_INDIAN_MOBILES: "true",
    RIO_PRIVATE_WEBSITE_HTTPS_ORIGIN: "https://rio-dec-event.vercel.app",
    RIO_PRIVATE_WEBSITE_GATEWAY_ORIGIN: "https://website-adapter-production.up.railway.app",
    RIO_REGISTRATION_PROXY_TOKEN: proxyToken,
    RIO_WEBSITE_RETURNING_KEY: returningKey,
  });
  assert.equal(config.adminBaseUrl, "http://admin-backend.railway.internal:8080");
  assert.throws(() => resolvePrivateWebsiteAdapterConfiguration({
    ENABLE_PRIVATE_WEBSITE_ADAPTER: "true",
    RIO_PRIVATE_API_BASE_URL: "http://127.0.0.1:4001",
    RIO_ADMIN_API_BASE_URL: "http://admin-backend.railway.internal:8080",
    RIO_PRIVATE_OPERATOR_TOKEN: token,
    RIO_PRIVATE_WEBSITE_STATIC_DIR: dir,
  }));

  let mode = "ok";
  const seenUrls = [];
  const { app } = createPrivateWebsiteAdapterApp(config, async (input, init) => {
    const url = String(input);
    seenUrls.push(url);
    if (mode === "error") return new Response(null, { status: 500 });
    if (mode === "timeout") {
      assert.ok(init?.signal instanceof AbortSignal);
      throw new DOMException("Timed out", "TimeoutError");
    }
    return new Response(JSON.stringify({ officialSeason: true, reusable: true, demo: false, active: true, registrationOpen: true }), {
      status: 200,
      headers: { "Content-Type": "application/json", "X-RIO-Profile": "official" },
    });
  });

  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise((resolve) => server.once("listening", resolve));
  const { port } = server.address();
  const origin = `http://127.0.0.1:${port}`;

  const ok = await fetch(`${origin}/api/event/winners?workflow=1&extra=ignored`);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get("x-rio-profile"), "official");
  assert.equal((await ok.json()).registrationOpen, true);
  assert.deepEqual(seenUrls, ["http://admin-backend.railway.internal:8080/api/event/winners?workflow=1"]);

  for (const method of ["POST", "PUT", "DELETE"]) {
    const badMethod = await fetch(`${origin}/api/event/winners?workflow=1`, { method });
    assert.equal(badMethod.status, 405);
    assert.equal(badMethod.headers.get("allow"), "GET");
  }

  assert.equal((await fetch(`${origin}/api/admin/dashboard`)).status, 404);

  mode = "error";
  const failed = await fetch(`${origin}/api/event/winners?workflow=1`);
  assert.equal(failed.status, 503);
  const failedText = await failed.text();
  assert.equal(failedText.includes("railway.internal"), false);
  assert.equal(JSON.parse(failedText).code, "EVENT_WINNERS_UNAVAILABLE");

  mode = "timeout";
  const timedOut = await fetch(`${origin}/api/event/winners?workflow=1`);
  assert.equal(timedOut.status, 503);
  assert.equal((await timedOut.json()).code, "EVENT_WINNERS_UNAVAILABLE");
});

test("official hosted adapter allows both exact official origins and enforces strict CORS preflight", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "rio-adapter-official-origins-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const operatorToken = randomBytes(32).toString("base64url");
  const proxyToken = randomBytes(32).toString("hex");
  const returningKey = randomBytes(32).toString("base64url");
  const baseEnv = {
    NODE_ENV: "production",
    ENABLE_PRIVATE_WEBSITE_ADAPTER: "true",
    HOST: "0.0.0.0",
    PORT: "8080",
    RIO_RDS_STAGE: "official",
    RIO_RDS_REGION: "ap-southeast-2",
    RIO_RDS_DATABASE: "rio_kolam",
    RIO_RDS_HOST: "rio-kolam-db.synthetic.ap-southeast-2.rds.amazonaws.com",
    RIO_CLIENT_WORKFLOW: "true",
    RIO_PRIVATE_API_BASE_URL: "http://rio-registration.railway.internal:4001",
    RIO_PRIVATE_API_ORIGIN: "http://127.0.0.1:4401",
    RIO_PRIVATE_OPERATOR_TOKEN: operatorToken,
    RIO_PRIVATE_WEBSITE_STATIC_DIR: dir,
    RIO_PRIVATE_WEBSITE_PARTICIPANT_WORKFLOW: "true",
    RIO_PRIVATE_WEBSITE_INDIAN_MOBILES: "true",
    RIO_PRIVATE_WEBSITE_HTTPS_ORIGIN: "https://event.riochildrenshospital.com",
    RIO_PRIVATE_WEBSITE_GATEWAY_ORIGIN: "https://website-adapter-production.up.railway.app",
    RIO_REGISTRATION_PROXY_TOKEN: proxyToken,
    RIO_WEBSITE_RETURNING_KEY: returningKey,
  };
  const config = resolvePrivateWebsiteAdapterConfiguration(baseEnv);
  assert.deepEqual(config.allowedOrigins, [
    "https://event.riochildrenshospital.com",
    "https://rio-dec-event.vercel.app",
  ]);
  const nonOfficialConfig = resolvePrivateWebsiteAdapterConfiguration({
    ...baseEnv,
    RIO_RDS_STAGE: undefined,
    RIO_RDS_REGION: undefined,
    RIO_RDS_DATABASE: undefined,
    RIO_RDS_HOST: undefined,
    RIO_CLIENT_WORKFLOW: undefined,
    RIO_PRIVATE_WEBSITE_HTTPS_ORIGIN: "https://rio-dec-event.vercel.app",
  });
  assert.deepEqual(nonOfficialConfig.allowedOrigins, ["https://rio-dec-event.vercel.app"]);

  const { app } = createPrivateWebsiteAdapterApp(config, async (input) => {
    const url = String(input);
    if (url.endsWith("/api/official-profile")) {
      return new Response(JSON.stringify({ official: true }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (url.endsWith("/api/private-photo-submissions/member-status")) {
      return new Response(JSON.stringify({ week: 1, registered: false, remaining: 1 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(null, { status: 404 });
  });

  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise((resolve) => server.once("listening", resolve));
  const { port } = server.address();
  const origin = `http://127.0.0.1:${port}`;
  const auth = { Authorization: `Bearer ${proxyToken}`, "Content-Type": "application/json" };
  const body = JSON.stringify({ whatsapp: "+919876543210" });

  for (const allowedOrigin of ["https://rio-dec-event.vercel.app", "https://event.riochildrenshospital.com"]) {
    const ok = await fetch(`${origin}/api/private-test/member-status`, {
      method: "POST",
      headers: { ...auth, Origin: allowedOrigin },
      body,
    });
    assert.equal(ok.status, 200);

    const preflight = await fetch(`${origin}/api/private-test/submissions`, {
      method: "OPTIONS",
      headers: { Origin: allowedOrigin },
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("access-control-allow-origin"), allowedOrigin);
    assert.match(preflight.headers.get("vary") ?? "", /Origin/i);
  }

  for (const rejectedOrigin of [
    "https://evil.example",
    "https://event.riochildrenshospital.com.evil.com",
    "https://preview-rio-dec-event.vercel.app",
    "*",
  ]) {
    const deniedPost = await fetch(`${origin}/api/private-test/member-status`, {
      method: "POST",
      headers: { ...auth, Origin: rejectedOrigin },
      body,
    });
    assert.equal(deniedPost.status, 403);
    assert.equal((await deniedPost.json()).code, "ORIGIN_NOT_ALLOWED");

    const deniedPreflight = await fetch(`${origin}/api/private-test/submissions`, {
      method: "OPTIONS",
      headers: { Origin: rejectedOrigin },
    });
    assert.equal(deniedPreflight.status, 403);
    assert.equal(deniedPreflight.headers.get("access-control-allow-origin"), null);
  }

  const missingOriginPost = await fetch(`${origin}/api/private-test/member-status`, {
    method: "POST",
    headers: auth,
    body,
  });
  assert.equal(missingOriginPost.status, 403);
  assert.equal((await missingOriginPost.json()).code, "ORIGIN_NOT_ALLOWED");

  const missingOriginPreflight = await fetch(`${origin}/api/private-test/submissions`, { method: "OPTIONS" });
  assert.equal(missingOriginPreflight.status, 403);

  const crossSitePost = await fetch(`${origin}/api/private-test/member-status`, {
    method: "POST",
    headers: { ...auth, Origin: "https://rio-dec-event.vercel.app", "Sec-Fetch-Site": "cross-site" },
    body,
  });
  assert.equal(crossSitePost.status, 403);

  const unauthPost = await fetch(`${origin}/api/private-test/member-status`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "https://rio-dec-event.vercel.app" },
    body,
  });
  assert.equal(unauthPost.status, 401);
});

test("resolvePhotoLimitBytes defaults to 5 MiB, supports 20 MiB, and blocks 50 MiB legacy flag", () => {
  assert.equal(resolvePhotoLimitBytes({}), standardPhotoBytes);
  assert.equal(resolvePhotoLimitBytes({ RIO_PHOTO_LIMIT_MB: "" }), standardPhotoBytes);
  assert.equal(resolvePhotoLimitBytes({ RIO_PHOTO_LIMIT_MB: "5" }), standardPhotoBytes);
  assert.equal(resolvePhotoLimitBytes({ RIO_PHOTO_LIMIT_MB: "20" }), largePhotoBytes);
  assert.equal(largePhotoBytes, 20 * 1024 * 1024);
  assert.equal(multipartPhotoLimit(largePhotoBytes), 41 * 1024 * 1024);
  for (const invalid of ["50", "10", "0", "-5", "abc"]) {
    assert.throws(() => resolvePhotoLimitBytes({ RIO_PHOTO_LIMIT_MB: invalid }), /Invalid photo limit configuration/);
  }
  assert.throws(
    () => resolvePhotoLimitBytes({ RIO_LARGE_PHOTO_GATEWAY_READY: "true" }),
    /Invalid photo limit configuration/,
  );
  assert.throws(
    () => resolvePhotoLimitBytes({ RIO_LARGE_PHOTO_GATEWAY_READY: "true", RIO_PHOTO_LIMIT_MB: "20" }),
    /Invalid photo limit configuration/,
  );
});

test("20 MiB adapter advertises limit, accepts two 20 MiB photos, rejects 20 MiB + 1, and handles mismatch or timeout", async (t) => {
  const proxyToken = randomBytes(32).toString("hex");
  const returningKey = randomBytes(32).toString("base64url");
  const competitionId = randomUUID();
  const roundId = randomUUID();
  const testPublicId = `RIO-${randomUUID()}`;
  let upstreamMode = "ok";

  const { app } = createPrivateWebsiteAdapterApp({
    host: "127.0.0.1",
    port: 4300,
    adapterOrigin: "https://event.riochildrenshospital.com",
    allowedOrigins: ["https://event.riochildrenshospital.com"],
    upstreamBaseUrl: "http://127.0.0.1:4001",
    upstreamOrigin: "http://127.0.0.1:4401",
    operatorToken: token,
    staticDir: tmpdir(),
    participantWorkflow: true,
    indianMobiles: true,
    clientWorkflow: true,
    maxPhotoBytes: largePhotoBytes,
    hosted: {
      gatewayOrigin: "https://website-adapter-production.up.railway.app",
      token: proxyToken,
      returningKey,
      recovery: true,
      official: true,
    },
  }, async (url, options) => {
    if (url === "http://127.0.0.1:4001/api/official-profile") {
      return Response.json({ official: true });
    }
    if (url === "http://127.0.0.1:4001/api/registrations") {
      return Response.json({ publicId: testPublicId }, { status: 201 });
    }
    if (url === "http://127.0.0.1:4001/api/returning-codes/verify") {
      return new Response(null, { status: 204 });
    }
    if (url === "http://127.0.0.1:4001/api/private-photo-submissions/member-status") {
      return Response.json({ publicId: testPublicId, submitted: false }, { status: 200 });
    }
    if (url === "http://127.0.0.1:4001/api/private-photo-submissions/check-person") {
      assert.equal(options.body.byteLength, largePhotoBytes);
      return new Response(null, { status: 204 });
    }
    if (url === "http://127.0.0.1:4001/api/private-photo-submissions/grants") {
      return Response.json({ uploadGrant: "grant-token", publicId: testPublicId }, { status: 200 });
    }
    if (url === "http://127.0.0.1:4001/api/private-photo-submissions") {
      if (upstreamMode === "mismatch") {
        return Response.json({ code: "PHOTO_TOO_LARGE" }, { status: 413 });
      }
      if (upstreamMode === "timeout") {
        throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
      }
      return Response.json({ publicId: testPublicId, stored: true }, { status: 201 });
    }
    throw new Error(`Unexpected upstream call: ${url}`);
  });

  const { origin } = await listen(t, app);
  const statusResponse = await fetch(`${origin}/api/private-test/status`, {
    headers: { Authorization: `Bearer ${proxyToken}` },
  });
  assert.equal(statusResponse.status, 200);
  const status = await statusResponse.json();
  assert.equal(status.maxPhotoBytes, largePhotoBytes);

  const exact20MiB = Buffer.alloc(largePhotoBytes, 0xab);
  const checkExact = await fetch(`${origin}/api/private-test/submissions?check=person`, {
    method: "POST",
    headers: {
      Origin: "https://event.riochildrenshospital.com",
      "X-RIO-Demo-Ticket": status.uploadTicket,
      "Content-Type": "image/jpeg",
    },
    body: exact20MiB,
  });
  assert.equal(checkExact.status, 204);

  const checkOversized = await fetch(`${origin}/api/private-test/submissions?check=person`, {
    method: "POST",
    headers: {
      Origin: "https://event.riochildrenshospital.com",
      "X-RIO-Demo-Ticket": status.uploadTicket,
      "Content-Type": "image/jpeg",
    },
    body: Buffer.alloc(largePhotoBytes + 1),
  });
  assert.equal(checkOversized.status, 413);
  assert.match((await checkOversized.json()).message, /20 MB/);

  const registered = await fetch(`${origin}/api/private-test/registrations`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${proxyToken}`,
      Origin: "https://event.riochildrenshospital.com",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ ...fixture, whatsapp: "+916000000160", competitionId, roundId }),
  });
  assert.equal(registered.status, 201);
  const member = await registered.json();

  const twoPhotoForm = new FormData();
  twoPhotoForm.set("publicId", testPublicId);
  twoPhotoForm.set("kolam", new Blob([exact20MiB], { type: "image/jpeg" }), "kolam.jpg");
  twoPhotoForm.set("verification", new Blob([exact20MiB], { type: "image/png" }), "verification.png");

  const uploadHeaders = {
    Origin: "https://event.riochildrenshospital.com",
    "X-RIO-Demo-Ticket": status.uploadTicket,
    "X-RIO-Participant-Code": member.returningCode,
    "X-RIO-Participant-Mobile": "+916000000160",
    "X-RIO-Competition": competitionId,
    "X-RIO-Round": roundId,
  };

  const twoPhotoOk = await fetch(`${origin}/api/private-test/submissions`, {
    method: "POST",
    headers: { ...uploadHeaders, "Idempotency-Key": randomUUID() },
    body: twoPhotoForm,
  });
  assert.equal(twoPhotoOk.status, 201);
  assert.equal((await twoPhotoOk.json()).publicId, testPublicId);

  upstreamMode = "mismatch";
  const mismatchForm = new FormData();
  mismatchForm.set("publicId", testPublicId);
  mismatchForm.set("kolam", new Blob([Buffer.alloc(6 * 1024 * 1024)], { type: "image/jpeg" }), "kolam.jpg");
  mismatchForm.set("verification", new Blob([Buffer.alloc(1024)], { type: "image/png" }), "verification.png");
  const mismatchResponse = await fetch(`${origin}/api/private-test/submissions`, {
    method: "POST",
    headers: { ...uploadHeaders, "Idempotency-Key": randomUUID() },
    body: mismatchForm,
  });
  assert.equal(mismatchResponse.status, 413);
  assert.equal((await mismatchResponse.json()).code, "PHOTO_TOO_LARGE");

  upstreamMode = "timeout";
  const timeoutResponse = await fetch(`${origin}/api/private-test/submissions`, {
    method: "POST",
    headers: { ...uploadHeaders, "Idempotency-Key": randomUUID() },
    body: mismatchForm,
  });
  assert.equal(timeoutResponse.status, 503);
  assert.equal((await timeoutResponse.json()).code, "UPLOAD_UNAVAILABLE");

  const oversizedMultipart = new FormData();
  oversizedMultipart.set("publicId", testPublicId);
  oversizedMultipart.set("kolam", new Blob([Buffer.alloc(largePhotoBytes + 1)], { type: "image/jpeg" }), "kolam.jpg");
  oversizedMultipart.set("verification", new Blob([Buffer.alloc(1024)], { type: "image/png" }), "verification.png");
  const multipartTooLarge = await fetch(`${origin}/api/private-test/submissions`, {
    method: "POST",
    headers: { ...uploadHeaders, "Idempotency-Key": randomUUID() },
    body: oversizedMultipart,
  });
  assert.equal(multipartTooLarge.status, 413);
});

test("returning participant workflow accepts Registration ID + mobile without returning code and blocks profile mutations", async (t) => {
  const origin = "https://event.riochildrenshospital.com";
  const mobile = "+919876543210";
  const validId = "RIO241";
  let dailySubmitted = false;

  const { app: adapterApp } = createPrivateWebsiteAdapterApp(
    {
      adapterOrigin: origin,
      upstreamBaseUrl: "http://127.0.0.1:4001",
      upstreamOrigin: "https://internal.example",
      operatorToken: "operator-token",
      staticDir: ".",
      participantWorkflow: true,
      clientWorkflow: true,
      indianMobiles: true,
      demoDeadline: Date.now() + 60_000,
      maxPhotoBytes: standardPhotoBytes,
    },
    async (url, init) => {
      const target = String(url);
      if (target.endsWith("/api/private-photo-submissions/member-status")) {
        const body = JSON.parse(String(init?.body ?? "{}"));
        if (body.whatsapp === mobile && body.publicId === validId) {
          return new Response(JSON.stringify({
            registered: true,
            publicId: validId,
            week: 1,
            remaining: dailySubmitted ? 0 : 1,
            allowance: "DAILY",
          }), { status: 200, headers: { "Content-Type": "application/json" } });
        }
        return new Response(JSON.stringify({ code: "PARTICIPANT_AUTH_REQUIRED" }), { status: 401 });
      }
      if (target.endsWith("/api/private-results/updates")) {
        const body = JSON.parse(String(init?.body ?? "{}"));
        if (body.whatsapp === mobile && body.publicId === validId) {
          return new Response(JSON.stringify({ registered: true, submissions: dailySubmitted ? 2 : 1, weeks: [] }), {
            status: 200, headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(null, { status: 401 });
      }
      if (target.endsWith("/api/private-photo-submissions/grants")) {
        return new Response(JSON.stringify({ uploadGrant: "grant-token" }), {
          status: 200, headers: { "Content-Type": "application/json" },
        });
      }
      if (target.endsWith("/api/private-photo-submissions")) {
        if (dailySubmitted) {
          return new Response(JSON.stringify({ code: "DAILY_LIMIT_REACHED" }), {
            status: 409, headers: { "Content-Type": "application/json" },
          });
        }
        dailySubmitted = true;
        return new Response(JSON.stringify({
          publicId: `RIO-${randomUUID()}`,
          submissionId: "RIO241-W1-02",
          week: 1,
          remaining: 0,
        }), { status: 201, headers: { "Content-Type": "application/json" } });
      }
      return new Response(null, { status: 404 });
    },
    async () => Date.now() + 60_000,
  );
  const server = adapterApp.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;
  const headers = { Origin: origin, "Sec-Fetch-Site": "same-origin", "Content-Type": "application/json" };

  // Valid Registration ID + mobile succeeds on member-status & updates
  const statusOk = await fetch(`${base}/api/private-test/member-status`, {
    method: "POST", headers, body: JSON.stringify({ whatsapp: "9876543210", registrationId: "rio241" }),
  });
  assert.equal(statusOk.status, 200);
  assert.equal((await statusOk.json()).publicId, validId);

  const updatesOk = await fetch(`${base}/api/private-test/updates`, {
    method: "POST", headers, body: JSON.stringify({ whatsapp: mobile, registrationId: validId }),
  });
  assert.equal(updatesOk.status, 200);
  assert.equal((await updatesOk.json()).registered, true);

  // Mismatched Registration ID or unknown mobile fails with 401
  const mismatch = await fetch(`${base}/api/private-test/member-status`, {
    method: "POST", headers, body: JSON.stringify({ whatsapp: mobile, registrationId: "RIO999" }),
  });
  assert.equal(mismatch.status, 401);

  const updatesMismatch = await fetch(`${base}/api/private-test/updates`, {
    method: "POST", headers, body: JSON.stringify({ whatsapp: mobile, registrationId: "RIO999" }),
  });
  assert.equal(updatesMismatch.status, 401);

  // Profile mutation without returning code is blocked (401)
  const profileBlocked = await fetch(`${base}/api/private-test/member-status`, {
    method: "POST", headers, body: JSON.stringify({
      whatsapp: mobile, registrationId: validId,
      profile: { address: "New Address", instagramConfirmed: true, photoUsageConsent: false },
    }),
  });
  assert.equal(profileBlocked.status, 401);

  // Returning photo submission succeeds with X-RIO-Participant-Id + X-RIO-Participant-Mobile
  const form = new FormData();
  form.set("publicId", validId);
  form.set("kolam", new Blob([Buffer.from([0xff, 0xd8, 0xff, 0xd9])], { type: "image/jpeg" }), "kolam.jpg");
  form.set("verification", new Blob([Buffer.from([0x89, 0x50, 0x4e, 0x47])], { type: "image/png" }), "person.png");
  const submitRes = await fetch(`${base}/api/private-test/submissions`, {
    method: "POST",
    headers: {
      Origin: origin,
      "Sec-Fetch-Site": "same-origin",
      "Idempotency-Key": randomUUID(),
      "X-RIO-Participant-Id": validId,
      "X-RIO-Participant-Mobile": mobile,
    },
    body: form,
  });
  assert.equal(submitRes.status, 201);
  assert.equal((await submitRes.json()).submissionId, "RIO241-W1-02");

  // Second submission on the same IST day is rejected with 409 DAILY_LIMIT_REACHED
  const dupRes = await fetch(`${base}/api/private-test/submissions`, {
    method: "POST",
    headers: {
      Origin: origin,
      "Sec-Fetch-Site": "same-origin",
      "Idempotency-Key": randomUUID(),
      "X-RIO-Participant-Id": validId,
      "X-RIO-Participant-Mobile": mobile,
    },
    body: form,
  });
  assert.equal(dupRes.status, 409);
  assert.equal((await dupRes.json()).code, "DAILY_LIMIT_REACHED");
});

test("lookup rate limiting isolates concurrent participants behind shared proxy and ignores spoofed X-Forwarded-For", async (t) => {
  const origin = "https://event.riochildrenshospital.com";
  const { app: adapterApp } = createPrivateWebsiteAdapterApp(
    {
      adapterOrigin: origin,
      upstreamBaseUrl: "http://127.0.0.1:4001",
      upstreamOrigin: "https://internal.example",
      operatorToken: "operator-token",
      staticDir: ".",
      participantWorkflow: true,
      clientWorkflow: true,
      indianMobiles: true,
      demoDeadline: Date.now() + 60_000,
      maxPhotoBytes: standardPhotoBytes,
    },
    async () => new Response(JSON.stringify({ registered: true, publicId: "RIO241", week: 1, remaining: 1 }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }),
    async () => Date.now() + 60_000,
  );
  const server = adapterApp.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;
  const headers = { Origin: origin, "Sec-Fetch-Site": "same-origin", "Content-Type": "application/json" };

  // 35 distinct concurrent participants behind the same proxy socket IP do not trigger false 429
  for (let i = 0; i < 35; i++) {
    const mobile = `+9198765430${String(i).padStart(2, "0")}`;
    const res = await fetch(`${base}/api/private-test/member-status`, {
      method: "POST",
      headers,
      body: JSON.stringify({ whatsapp: mobile, registrationId: `RIO${100 + i}` }),
    });
    assert.equal(res.status, 200);
  }

  // Repeated lookups targeting one mobile fail with 429 even when X-Forwarded-For / X-Real-IP are spoofed
  const targetMobile = "+919999988888";
  for (let i = 0; i < 15; i++) {
    const res = await fetch(`${base}/api/private-test/member-status`, {
      method: "POST",
      headers: { ...headers, "X-Forwarded-For": `203.0.113.${i + 1}`, "X-Real-IP": `198.51.100.${i + 1}` },
      body: JSON.stringify({ whatsapp: targetMobile, registrationId: "RIO241" }),
    });
    assert.equal(res.status, 200);
  }
  const throttled = await fetch(`${base}/api/private-test/member-status`, {
    method: "POST",
    headers: { ...headers, "X-Forwarded-For": "203.0.113.250", "X-Real-IP": "198.51.100.250" },
    body: JSON.stringify({ whatsapp: targetMobile, registrationId: "RIO241" }),
  });
  assert.equal(throttled.status, 429);
  assert.equal((await throttled.json()).code, "RATE_LIMITED");
  assert.ok(Number(throttled.headers.get("Retry-After")) >= 1);
});

test("adapter forwards ALREADY_REGISTERED 409 with returning-flow message and never maps arbitrary 409s", async (t) => {
  const origin = "https://event.riochildrenshospital.com";
  let upstreamCode = "ALREADY_REGISTERED";
  const { app: adapterApp } = createPrivateWebsiteAdapterApp(
    {
      adapterOrigin: origin,
      upstreamBaseUrl: "http://127.0.0.1:4101",
      upstreamOrigin: "https://internal.example",
      operatorToken: "test-operator-token",
      staticDir: ".",
      participantWorkflow: true,
      indianMobiles: true,
      demoDeadline: Date.now() + 60_000,
    },
    async (url) => {
      if (String(url).includes("/member-status")) {
        return new Response(JSON.stringify({ registered: false, week: 1, remaining: 2 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ code: upstreamCode, message: "Upstream conflict" }), {
        status: 409,
        headers: { "Content-Type": "application/json" },
      });
    },
  );
  const server = adapterApp.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;
  const headers = { Origin: origin, "Sec-Fetch-Site": "same-origin", "Content-Type": "application/json" };
  const body = JSON.stringify({
    fullName: "Test Participant",
    age: 25,
    whatsapp: "+919876543210",
    locality: "Chennai",
    address: "12 Sample Street",
    accepted: true,
    eligible: true,
  });

  const duplicate = await fetch(`${base}/api/private-test/registrations`, { method: "POST", headers, body });
  assert.equal(duplicate.status, 409);
  const dupPayload = await duplicate.json();
  assert.equal(dupPayload.code, "ALREADY_REGISTERED");
  assert.equal(
    dupPayload.message,
    "This WhatsApp number is already registered. If you would like to submit another Kolam entry, click the button below.",
  );
  assert.doesNotMatch(dupPayload.message, /returning code/i);

  upstreamCode = "OTHER_CONFLICT";
  const otherConflict = await fetch(`${base}/api/private-test/registrations`, { method: "POST", headers, body });
  assert.equal(otherConflict.status, 409);
  const otherPayload = await otherConflict.json();
  assert.equal(otherPayload.code, "OTHER_CONFLICT");
  assert.doesNotMatch(otherPayload.message, /already registered/i);
  assert.doesNotMatch(otherPayload.message, /returning code/i);
});
