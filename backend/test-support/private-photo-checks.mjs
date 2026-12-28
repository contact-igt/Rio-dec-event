import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { PrismaPg } from "@prisma/adapter-pg";
import sharp from "sharp";
import { PrismaClient } from "../src/generated/prisma/client.ts";
import { createPrivateRegistrationApp } from "../src/private-registration-server.ts";
import { privatePhotoRoutes } from "../src/private-photo-routes.ts";
import { createPrivatePhotoSubmissions } from "../src/private-photo-submissions.ts";
import { maximumPhotoBytes } from "../src/photo-upload-limits.ts";

export async function exercisePrivatePhotoUploads(admin, target, firstRef, secondRef) {
  const role = "rio_private_photo_test";
  const roundId = randomUUID();
  const nextRoundId = randomUUID();
  const startingTime = Date.UTC(2026, 11, 16, 10);
  const oneWeek = 7 * 24 * 60 * 60_000;
  let current = startingTime;
  const now = () => current;
  await admin.query(`
    CREATE ROLE ${role} LOGIN PASSWORD '${target.password}';
    GRANT CONNECT ON DATABASE postgres TO ${role};
    GRANT USAGE ON SCHEMA public TO ${role};
    GRANT SELECT (id, public_id, whatsapp, name, relation_name, age, email, locality, address) ON public.participants TO ${role};
    GRANT SELECT (legacy_public_id) ON public.participants TO ${role};
    GRANT USAGE ON SEQUENCE public.participant_registration_id_seq TO ${role};
    GRANT INSERT (id, public_id, whatsapp, name, relation_name, age, email, locality, address, consent_at, created_at, updated_at)
      ON public.participants TO ${role};
    GRANT SELECT (id, status, opens_at, closes_at) ON public.rounds TO ${role};
    GRANT SELECT (id, public_id, participant_id, round_id, slot, status, reservation_expires_at)
      ON public.submissions TO ${role};
    GRANT INSERT (id, public_id, participant_id, round_id, slot, status, reservation_expires_at, created_at, updated_at)
      ON public.submissions TO ${role};
    GRANT UPDATE (status, reservation_expires_at, submitted_at, updated_at), DELETE ON public.submissions TO ${role};
    GRANT SELECT (id, submission_id, kind, object_key, content_type, size_bytes)
      ON public.submission_images TO ${role};
    GRANT INSERT (id, submission_id, kind, object_key, content_type, size_bytes, created_at, updated_at), DELETE
      ON public.submission_images TO ${role};
  `);
  await admin.query(`INSERT INTO public.rounds (id, number, opens_at, closes_at, status, updated_at)
    VALUES ($1, 1, $3, $4, 'OPEN', $3), ($2, 2, $4, $5, 'PLANNED', $3)`,
  [roundId, nextRoundId, new Date(startingTime - 1000), new Date(startingTime + oneWeek), new Date(startingTime + 2 * oneWeek)]);

  const prisma = new PrismaClient({ adapter: new PrismaPg({ ...target, user: role, max: 4 }) });
  const token = randomBytes(32).toString("base64url");
  const access = { token, expiresAt: startingTime + 2 * oneWeek, fixtures: new Set() };
  const origin = "http://127.0.0.1:4401";
  const objects = new Map();
  let uploads = 0;
  let failVerification = false;
  let failRemoval = false;
  let pendingMain;
  let verificationFailed;
  const storage = {
    async put(key, photo) {
      if (failVerification && photo.kind === "VERIFICATION") {
        failVerification = false;
        verificationFailed?.();
        throw new Error("Synthetic storage failure");
      }
      if (photo.kind === "MAIN" && pendingMain) await pendingMain;
      uploads++;
      if (objects.has(key)) assert.equal(objects.get(key).sha256, photo.sha256);
      objects.set(key, photo);
    },
    async remove(key) {
      if (failRemoval) {
        failRemoval = false;
        throw new Error("Synthetic cleanup failure");
      }
      objects.delete(key);
    },
  };
  const png = await sharp({ create: { width: 48, height: 48, channels: 3, background: "#2c5965" } }).png().toBuffer();
  const pngB = await sharp({ create: { width: 48, height: 48, channels: 3, background: "#456955" } }).png().toBuffer();
  const pngC = await sharp({ create: { width: 48, height: 48, channels: 3, background: "#66537c" } }).png().toBuffer();
  const jpeg = await sharp({ create: { width: 48, height: 48, channels: 3, background: "#94522d" } }).jpeg().toBuffer();

  function image(body, type) { return new Blob([body], { type }); }
  function form({ main = image(png, "image/png"), verification = image(jpeg, "image/jpeg") } = {}) {
    const data = new FormData();
    data.append("kolam", main, "synthetic-kolam");
    if (verification) data.append("verification", verification, "synthetic-verification");
    return data;
  }

  const servers = [];
  async function setup(id) {
    const submissions = createPrivatePhotoSubmissions({
      prisma, storage, roundId: id, now,
      allowParticipant: ({ whatsapp }) => ["+12025550100", "+12025550101"].includes(whatsapp),
    });
    const app = createPrivateRegistrationApp(prisma.participant, access, now,
      privatePhotoRoutes(submissions, { ...access, roundId: id, origin, now, personDetector: async () => "present" }));
    const server = app.listen(0, "127.0.0.1");
    servers.push(server);
    await once(server, "listening");
    return { submissions, url: `http://127.0.0.1:${server.address().port}/api/private-photo-submissions` };
  }
  async function requestGrant(url, publicId) {
    const response = await fetch(url + "/grants", { method: "POST",
      headers: { "Content-Type": "application/json", authorization: `Bearer ${token}`, origin },
      body: JSON.stringify({ publicId }),
    });
    assert.equal(response.status, 200);
    return (await response.json()).uploadGrant;
  }
  function submit(url, grant, body = form(), requestId = randomUUID(), authenticated = true) {
    return fetch(url, { method: "POST", body, headers: {
      ...(authenticated ? { authorization: `Bearer ${token}` } : {}),
      origin, "X-RIO-Upload-Grant": grant, "Idempotency-Key": requestId,
    } });
  }
  async function expectStatus(response, status, code) {
    const content = await response.json();
    assert.equal(response.status, status, JSON.stringify(content));
    if (code) assert.equal(content.code, code);
    return content;
  }

  try {
    const { submissions, url } = await setup(roundId);
    await expectStatus(await submit(url, "", form(), randomUUID(), false), 401, "UNAUTHORIZED");
    await expectStatus(await submit(url, firstRef), 401, "UPLOAD_GRANT_REQUIRED");
    const grant = await requestGrant(url, firstRef);
    await expectStatus(await submit(url, grant, form({ verification: null })), 400, "TWO_PHOTOS_REQUIRED");
    await expectStatus(await submit(url, grant, form({ main: image(jpeg, "image/png") })), 415, "PHOTO_TYPE_UNSUPPORTED");
    await expectStatus(await submit(url, grant, form({ main: image(png.subarray(0, 50), "image/png") })), 422, "PHOTO_INVALID");
    await expectStatus(await submit(url, grant, form({ verification: image(png, "image/png") })), 422, "IDENTICAL_PHOTOS");
    await expectStatus(await submit(url, grant, form({
      main: image(Buffer.alloc(maximumPhotoBytes + 1), "image/png"),
    })), 413, "PHOTO_TOO_LARGE");
    assert.equal(objects.size, 0);

    const requestId = randomUUID();
    const initial = await expectStatus(await submit(url, grant, form(), requestId), 201);
    assert.equal((await expectStatus(await submit(url, grant, form(), requestId), 200)).publicId, initial.publicId);
    assert.equal(uploads, 2);
    await expectStatus(await submit(url, grant, form({ main: image(jpeg, "image/jpeg") }), requestId), 422, "IDENTICAL_PHOTOS");
    const racing = await Promise.all([
      submit(url, grant, form({ main: image(pngB, "image/png") })),
      submit(url, grant, form({ main: image(pngC, "image/png") })),
    ]);
    assert.equal(racing.filter(({ status }) => status === 201).length, 1);
    assert.equal(racing.filter(({ status }) => status === 409 || status === 429).length, 1);
    assert.equal(objects.size, 4);
    const rows = await admin.query(`SELECT s.status, s.slot, i.kind, i.object_key, i.content_type, i.size_bytes
      FROM public.submissions s JOIN public.submission_images i ON i.submission_id=s.id ORDER BY s.slot, i.kind`);
    assert.equal(rows.rowCount, 4);
    assert.deepEqual(rows.rows.map((row) => row.slot), [1, 1, 2, 2]);
    for (const row of rows.rows) {
      assert.equal(row.status, "SUBMITTED");
      assert.equal(objects.get(row.object_key).kind, row.kind);
      assert.equal(objects.get(row.object_key).contentType, row.content_type);
      assert.equal(objects.get(row.object_key).body.length, row.size_bytes);
    }

    const second = await requestGrant(url, secondRef);
    const retry = randomUUID();
    failVerification = true;
    const main = Promise.withResolvers();
    const failed = Promise.withResolvers();
    pendingMain = main.promise;
    verificationFailed = failed.resolve;
    let finished = false;
    const interrupted = submit(url, second, form(), retry).finally(() => { finished = true; });
    try {
      await Promise.race([failed.promise, interrupted.then(() => assert.fail("Both object writes must settle before returning"))]);
      assert.equal(finished, false);
    } finally {
      main.resolve();
      pendingMain = undefined;
      verificationFailed = undefined;
    }
    await expectStatus(await interrupted, 503, "UPLOAD_UNAVAILABLE");
    assert.equal(objects.size, 5);
    current += 2 * 60_000 + 1;
    await expectStatus(await submit(url, second, form({ main: image(pngC, "image/png") }), retry), 409, "UPLOAD_KEY_CONFLICT");
    await expectStatus(await submit(url, second, form(), retry), 201);
    assert.equal(objects.size, 6);
    failVerification = true;
    await expectStatus(await submit(url, second, form({ main: image(pngB, "image/png") })), 503, "UPLOAD_UNAVAILABLE");
    assert.equal(objects.size, 7);
    const incomplete = await admin.query(`SELECT s.status, count(i.id)::int AS tracked
      FROM public.submissions s JOIN public.submission_images i ON i.submission_id = s.id
      WHERE s.status = 'RESERVED' GROUP BY s.status`);
    assert.deepEqual(incomplete.rows, [{ status: "RESERVED", tracked: 2 }]);
    assert.equal(await submissions.reconcileExpired(), 0);
    assert.equal(objects.size, 7);
    current += 2 * 60_000 + 1;
    failRemoval = true;
    assert.equal(await submissions.reconcileExpired(), 1);
    assert.equal((await admin.query("SELECT id FROM public.submissions WHERE status='RESERVED'")).rowCount, 1);
    assert.equal(await submissions.reconcileExpired(), 0);
    assert.equal(objects.size, 6);
    assert.equal((await admin.query("SELECT id FROM public.submissions WHERE status='RESERVED'")).rowCount, 0);
    await expectStatus(await submit(url, second, form({ main: image(pngB, "image/png") })), 201);
    assert.equal(objects.size, 8);

    current += oneWeek;
    await admin.query("UPDATE public.rounds SET status = CASE WHEN number = 2 THEN 'OPEN' ELSE 'CLOSED' END::\"RoundStatus\"");
    const next = await setup(nextRoundId);
    await expectStatus(await submit(url, await requestGrant(url, firstRef)), 409, "ROUND_CLOSED");
    await expectStatus(await submit(next.url, await requestGrant(next.url, firstRef)), 201);
    assert.equal(objects.size, 10);
  } finally {
    for (const server of servers) await new Promise((resolve) => server.close(resolve));
    await prisma.$disconnect();
  }
}
