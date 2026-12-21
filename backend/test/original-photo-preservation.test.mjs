import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import express from "express";
import sharp from "sharp";
import { createAdminImageSigner, createImagePreview } from "../src/admin-images.ts";
import { boundedPhotoUpload } from "../src/bounded-photo-upload.ts";
import { detectPerson } from "../src/person-photo.ts";
import {
  largePhotoBytes,
  maximumPhotoPixels,
  multipartPhotoLimit,
  resolvePhotoLimitBytes,
  standardPhotoBytes,
} from "../src/photo-upload-limits.ts";
import { decodePhoto } from "../src/private-photo-routes.ts";
import { privatePhotoPrefix } from "../src/private-photo-storage.ts";

function sha256(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

test("decodePhoto preserves original JPEG/PNG bytes and EXIF metadata byte-for-byte", async () => {
  const original = await sharp({
    create: { width: 320, height: 200, channels: 3, background: "#303573" },
  })
    .jpeg({ quality: 92 })
    .withMetadata({ orientation: 6 })
    .toBuffer();

  const decoded = await decodePhoto(
    { kind: "MAIN", mimeType: "image/jpeg", body: original, filename: "kolam-original.jpg" },
    largePhotoBytes,
  );

  assert.equal(decoded.contentType, "image/jpeg");
  assert.equal(Buffer.compare(decoded.body, original), 0);
  assert.equal(decoded.sha256, sha256(original));

  const metadata = await sharp(decoded.body).metadata();
  assert.equal(metadata.orientation, 6);
  assert.equal(metadata.width, 320);
  assert.equal(metadata.height, 200);
});

test("high-resolution 7008x4672 (32.74 MP) JPEG is accepted across upload, person check, and admin preview", async () => {
  const highRes = await sharp({
    create: { width: 7008, height: 4672, channels: 3, background: "#486a56" },
  })
    .jpeg({ quality: 85 })
    .toBuffer();

  assert.ok(highRes.length < largePhotoBytes);

  const decoded = await decodePhoto(
    { kind: "MAIN", mimeType: "image/jpeg", body: highRes, filename: "dslr-kolam.jpg" },
    largePhotoBytes,
  );
  assert.equal(Buffer.compare(decoded.body, highRes), 0);
  assert.equal(decoded.sha256, sha256(highRes));

  const personResult = await detectPerson(highRes);
  assert.ok(["present", "absent", "uncertain"].includes(personResult));

  const preview = createImagePreview(async () => highRes);
  const webp = await preview("high-res-key");
  assert.ok(webp);
  const previewMeta = await sharp(webp).metadata();
  assert.equal(previewMeta.format, "webp");
  assert.equal(previewMeta.width, 512);
  assert.ok((previewMeta.height ?? 0) <= 512);
});

test("images exceeding 50 MP are rejected by upload validation, person detection, and preview", async () => {
  assert.equal(maximumPhotoPixels, 50_000_000);
  const over50Mp = await sharp({
    create: { width: 7100, height: 7100, channels: 3, background: "#23275a" },
  })
    .png({ compressionLevel: 9 })
    .toBuffer();

  await assert.rejects(
    () => decodePhoto({ kind: "MAIN", mimeType: "image/png", body: over50Mp }, largePhotoBytes),
    (error) =>
      typeof error === "object" &&
      error !== null &&
      "status" in error &&
      error.status === 422 &&
      "code" in error &&
      error.code === "PHOTO_INVALID",
  );

  await assert.rejects(() => detectPerson(over50Mp));

  const preview = createImagePreview(async () => over50Mp);
  assert.equal(await preview("bomb-key"), undefined);
});

test("EXIF orientation is respected in previews, perceptual hashing, and person detection without mutating original", async () => {
  const upright = await sharp({
    create: { width: 200, height: 400, channels: 3, background: "#a04f6b" },
  })
    .jpeg({ quality: 95 })
    .toBuffer();

  const oriented = await sharp({
    create: { width: 400, height: 200, channels: 3, background: "#a04f6b" },
  })
    .jpeg({ quality: 95 })
    .withMetadata({ orientation: 6 })
    .toBuffer();

  const decodedUpright = await decodePhoto({ kind: "MAIN", mimeType: "image/jpeg", body: upright }, largePhotoBytes);
  const decodedOriented = await decodePhoto({ kind: "MAIN", mimeType: "image/jpeg", body: oriented }, largePhotoBytes);

  assert.equal(decodedOriented.perceptualHash, decodedUpright.perceptualHash);
  assert.equal((await sharp(decodedOriented.body).metadata()).orientation, 6);

  const preview = createImagePreview(async () => oriented);
  const webp = await preview("exif-key");
  assert.ok(webp);
  const meta = await sharp(webp).metadata();
  assert.equal(meta.width, 200);
  assert.equal(meta.height, 400);

  const personResult = await detectPerson(oriented);
  assert.ok(["present", "absent", "uncertain"].includes(personResult));
});

test("malformed and unsupported photo payloads fail safely", async () => {
  await assert.rejects(
    () => decodePhoto({ kind: "MAIN", mimeType: "image/jpeg", body: Buffer.alloc(0) }, largePhotoBytes),
    (error) => typeof error === "object" && error !== null && "code" in error && error.code === "PHOTO_TYPE_UNSUPPORTED",
  );

  const corruptJpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("corrupt-data")]);
  await assert.rejects(
    () => decodePhoto({ kind: "MAIN", mimeType: "image/jpeg", body: corruptJpeg }, largePhotoBytes),
    (error) => typeof error === "object" && error !== null && "code" in error && error.code === "PHOTO_INVALID",
  );

  await assert.rejects(
    () => decodePhoto({ kind: "MAIN", mimeType: "image/webp", body: Buffer.from("RIFF1234WEBP") }, largePhotoBytes),
    (error) => typeof error === "object" && error !== null && "code" in error && error.code === "PHOTO_TYPE_UNSUPPORTED",
  );
});

test("5 MiB and 20 MiB boundaries and admin 20 MiB preview limit are enforced", async () => {
  assert.equal(resolvePhotoLimitBytes({}), standardPhotoBytes);
  assert.equal(resolvePhotoLimitBytes({ RIO_PHOTO_LIMIT_MB: "5" }), standardPhotoBytes);
  assert.equal(resolvePhotoLimitBytes({ RIO_PHOTO_LIMIT_MB: "20" }), largePhotoBytes);

  const sampleJpeg = await sharp({
    create: { width: 64, height: 64, channels: 3, background: "#303573" },
  })
    .jpeg()
    .toBuffer();

  const padded5MiB = Buffer.concat([sampleJpeg, Buffer.alloc(standardPhotoBytes - sampleJpeg.length)]);
  const over5MiB = Buffer.concat([padded5MiB, Buffer.from([0x00])]);
  assert.equal((await decodePhoto({ kind: "MAIN", mimeType: "image/jpeg", body: padded5MiB }, standardPhotoBytes)).body.length, standardPhotoBytes);
  await assert.rejects(
    () => decodePhoto({ kind: "MAIN", mimeType: "image/jpeg", body: over5MiB }, standardPhotoBytes),
    (error) => typeof error === "object" && error !== null && "code" in error && error.code === "PHOTO_TOO_LARGE",
  );

  const padded20MiB = Buffer.concat([sampleJpeg, Buffer.alloc(largePhotoBytes - sampleJpeg.length)]);
  const over20MiB = Buffer.concat([padded20MiB, Buffer.from([0x00])]);
  assert.equal((await decodePhoto({ kind: "MAIN", mimeType: "image/jpeg", body: padded20MiB }, largePhotoBytes)).body.length, largePhotoBytes);
  await assert.rejects(
    () => decodePhoto({ kind: "MAIN", mimeType: "image/jpeg", body: over20MiB }, largePhotoBytes),
    (error) => typeof error === "object" && error !== null && "code" in error && error.code === "PHOTO_TOO_LARGE",
  );

  let mockedLength = 18 * 1024 * 1024;
  const mockClient = {
    send: async (command) => {
      if (command instanceof GetObjectCommand) {
        return {
          ContentLength: mockedLength,
          Body: {
            transformToByteArray: async () => new Uint8Array(sampleJpeg),
            destroy: () => {},
          },
        };
      }
      throw new Error("Unexpected command");
    },
  };

  const signer = createAdminImageSigner("123456789012", mockClient);
  const roundId = "11111111-1111-4111-8111-111111111111";
  const submissionId = "22222222-2222-4222-8222-222222222222";
  const validKey = `${privatePhotoPrefix}/${roundId}/${submissionId}/main-${"a".repeat(64)}.jpg`;
  const preview18MiB = await signer.preview?.({ kind: "MAIN", objectKey: validKey, contentType: "image/jpeg" }, roundId, submissionId);
  assert.ok(preview18MiB);

  mockedLength = largePhotoBytes + 1;
  const overKey = `${privatePhotoPrefix}/${roundId}/${submissionId}/main-${"b".repeat(64)}.jpg`;
  const previewOver20MiB = await signer.preview?.({ kind: "MAIN", objectKey: overKey, contentType: "image/jpeg" }, roundId, submissionId);
  assert.equal(previewOver20MiB, undefined);
});

test("high-resolution 7008x4672 (32.74 MP) PNG preserves exact bytes and preview does not overwrite original", async (t) => {
  const highResPng = await sharp({
    create: { width: 7008, height: 4672, channels: 3, background: "#303573" },
  })
    .png({ compressionLevel: 9 })
    .toBuffer();

  const expectedHash = sha256(highResPng);
  const decoded = await decodePhoto(
    { kind: "MAIN", mimeType: "image/png", body: highResPng, filename: "high-res.png" },
    largePhotoBytes,
  );
  assert.equal(Buffer.compare(decoded.body, highResPng), 0);
  assert.equal(decoded.sha256, expectedHash);

  const stored = Buffer.from(decoded.body);
  const s3Commands = [];
  const mockClient = {
    send: async (command) => {
      s3Commands.push(command.constructor.name);
      if (command instanceof GetObjectCommand) {
        return {
          ContentLength: stored.length,
          Body: {
            transformToByteArray: async () => new Uint8Array(stored),
            destroy: () => {},
          },
        };
      }
      throw new Error("Unexpected S3 write or command during preview");
    },
  };

  const signer = createAdminImageSigner("123456789012", mockClient);
  const roundId = "11111111-1111-4111-8111-111111111111";
  const submissionId = "22222222-2222-4222-8222-222222222222";
  const key = `${privatePhotoPrefix}/${roundId}/${submissionId}/main-${expectedHash}.png`;
  const preview = await signer.preview?.({ kind: "MAIN", objectKey: key, contentType: "image/png" }, roundId, submissionId);
  assert.ok(preview);
  const previewMeta = await sharp(preview).metadata();
  assert.equal(previewMeta.format, "webp");
  assert.equal(previewMeta.width, 512);
  assert.deepEqual(s3Commands, ["GetObjectCommand"]);
  assert.equal(sha256(stored), expectedHash);
  assert.equal(Buffer.compare(stored, highResPng), 0);

  const rssMb = (process.memoryUsage().rss / (1024 * 1024)).toFixed(1);
  t.diagnostic(`RSS after 7008x4672 PNG decode + preview: ${rssMb} MiB`);
});

test("multipage and animated images are rejected", async () => {
  const animatedWebp = await sharp({
    create: { width: 16, height: 32, channels: 3, background: "#303573" },
  })
    .webp({ pageHeight: 16 })
    .toBuffer();
  const webpMeta = await sharp(animatedWebp).metadata();
  assert.equal(webpMeta.format, "webp");

  for (const mimeType of ["image/webp", "image/png", "image/jpeg"]) {
    await assert.rejects(
      () => decodePhoto({ kind: "MAIN", mimeType, body: animatedWebp }, largePhotoBytes),
      (error) => typeof error === "object" && error !== null && "code" in error && error.code === "PHOTO_TYPE_UNSUPPORTED",
    );
  }

  const gifHeader = Buffer.from("GIF89a\x01\x00\x01\x00\x80\x00\x00\xff\xff\xff\x00\x00\x00!\xf9\x04\x00\x00\x00\x00\x00,\x00\x00\x00\x00\x01\x00\x01\x00\x00\x02\x02D\x01\x00;");
  await assert.rejects(
    () => decodePhoto({ kind: "MAIN", mimeType: "image/png", body: gifHeader }, largePhotoBytes),
    (error) => typeof error === "object" && error !== null && "code" in error && error.code === "PHOTO_TYPE_UNSUPPORTED",
  );
});

test("concurrent large JPEG and PNG upload processing bounds concurrency and preserves bytes", async (t) => {
  const baseJpeg = await sharp({
    create: { width: 1200, height: 900, channels: 3, background: "#303573" },
  })
    .jpeg({ quality: 90 })
    .toBuffer();
  const basePng = await sharp({
    create: { width: 900, height: 1200, channels: 3, background: "#486a56" },
  })
    .png()
    .toBuffer();

  const largeJpeg = Buffer.concat([baseJpeg, Buffer.alloc(12 * 1024 * 1024 - baseJpeg.length)]);
  const largePng = Buffer.concat([basePng, Buffer.alloc(12 * 1024 * 1024 - basePng.length)]);
  const expectedJpegHash = sha256(largeJpeg);
  const expectedPngHash = sha256(largePng);

  let inFlight = 0;
  let maxInFlight = 0;
  const app = express();
  app.post(
    "/upload",
    boundedPhotoUpload(
      multipartPhotoLimit(largePhotoBytes),
      async (request, response) => {
        inFlight++;
        maxInFlight = Math.max(maxInFlight, inFlight);
        try {
          const isPng = request.get("X-Photo-Kind") === "png";
          const decoded = await decodePhoto(
            {
              kind: "MAIN",
              mimeType: isPng ? "image/png" : "image/jpeg",
              body: request.body,
            },
            largePhotoBytes,
          );
          await new Promise((resolve) => setTimeout(resolve, 25));
          response.json({ sha256: decoded.sha256, bytes: decoded.body.length });
        } finally {
          inFlight--;
        }
      },
      ["image/jpeg", "image/png"],
      { capacity: 4, timeoutMs: 5000 },
    ),
  );

  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, "listening");
  const { port } = server.address();

  const requests = [
    fetch(`http://127.0.0.1:${port}/upload`, {
      method: "POST",
      headers: { "Content-Type": "image/jpeg", "X-Photo-Kind": "jpeg" },
      body: largeJpeg,
    }),
    fetch(`http://127.0.0.1:${port}/upload`, {
      method: "POST",
      headers: { "Content-Type": "image/png", "X-Photo-Kind": "png" },
      body: largePng,
    }),
    fetch(`http://127.0.0.1:${port}/upload`, {
      method: "POST",
      headers: { "Content-Type": "image/jpeg", "X-Photo-Kind": "jpeg" },
      body: largeJpeg,
    }),
  ];

  const responses = await Promise.all(requests);
  assert.ok(maxInFlight <= 2, `Expected maxInFlight <= 2, got ${maxInFlight}`);
  const payloads = await Promise.all(responses.map(async (res) => {
    assert.equal(res.status, 200);
    return res.json();
  }));

  assert.equal(payloads[0].sha256, expectedJpegHash);
  assert.equal(payloads[1].sha256, expectedPngHash);
  assert.equal(payloads[2].sha256, expectedJpegHash);

  const rssMb = (process.memoryUsage().rss / (1024 * 1024)).toFixed(1);
  t.diagnostic(`RSS after 3 concurrent 12 MiB uploads (maxInFlight=${maxInFlight}): ${rssMb} MiB`);
});
