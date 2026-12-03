import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { createPrivatePhotoStorage, privatePhotoKey } from "../src/private-photo-storage.ts";

const owner = "000000000000";
const body = Buffer.from("opaque synthetic storage test payload");
const photo = { body, kind: "MAIN", contentType: "image/png", sha256: createHash("sha256").update(body).digest("hex") };
const key = privatePhotoKey("fixture-round", "fixture-entry", photo);

test("private S3 writes use conditional creation, encryption, checksum and owner pinning", async () => {
  const calls = [];
  let existing = false;
  const storage = createPrivatePhotoStorage(owner, {
    async send(command, options) {
      assert.ok(options.abortSignal);
      calls.push(command);
      if (command.constructor.name === "PutObjectCommand" && existing) {
        throw Object.assign(new Error(), { name: "PreconditionFailed" });
      }
      if (command.constructor.name === "HeadObjectCommand") {
        return { ContentLength: body.length, ContentType: "image/png", Metadata: { sha256: photo.sha256 },
          ServerSideEncryption: "AES256" };
      }
      return {};
    },
  });
  await storage.put(key, photo);
  existing = true;
  await storage.put(key, photo);
  await storage.remove(key);
  assert.deepEqual(calls.map((command) => command.constructor.name), [
    "GetBucketVersioningCommand", "PutObjectCommand", "PutObjectCommand", "HeadObjectCommand", "DeleteObjectCommand",
  ]);
  assert.ok(calls.every(({ input }) => input.Bucket === "rio-kolam-submissions-dev-sydney" && input.ExpectedBucketOwner === owner));
  assert.deepEqual(calls[1].input, {
    Bucket: "rio-kolam-submissions-dev-sydney", ExpectedBucketOwner: owner, Key: key, Body: body,
    ContentType: "image/png", ContentLength: body.length,
    ChecksumSHA256: Buffer.from(photo.sha256, "hex").toString("base64"),
    ServerSideEncryption: "AES256", Metadata: { sha256: photo.sha256 }, IfNoneMatch: "*",
  });
  await assert.rejects(storage.remove("unrelated/path"), /Invalid private photo object key/);
});

test("versioned or version-suspended buckets fail closed before any object write", async () => {
  for (const status of ["Enabled", "Suspended"]) {
    const calls = [];
    const storage = createPrivatePhotoStorage(owner, {
      async send(command) {
        calls.push(command.constructor.name);
        return { Status: status };
      },
    });
    await assert.rejects(storage.put(key, photo), /unversioned test bucket/);
    assert.deepEqual(calls, ["GetBucketVersioningCommand"]);
  }
});
