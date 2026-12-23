import assert from "node:assert/strict";
import { test } from "node:test";
import {
  clearRegistrationRecovery,
  readRegistrationRecovery,
  registrationRecoveryStorageKey,
  registrationRecoveryTtlMs,
  writeRegistrationRecovery,
} from "../lib/mobile-registration-recovery.ts";
import { arePhotoFilesIdentical, createPhotoThumbnail, scaledThumbnailSize } from "../lib/photo-thumbnail.ts";

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, value),
    removeItem: (key) => map.delete(key),
  };
}

test("Step 1 registration recovery persists publicId across reload within TTL and clears on completion", () => {
  const storage = memoryStorage();
  let now = 1_700_000_000_000;

  const saved = writeRegistrationRecovery("RIO369", storage, () => now);
  assert.equal(saved?.publicId, "RIO369");
  assert.equal(readRegistrationRecovery(storage, () => now + 60_000)?.publicId, "RIO369");

  // Completing Step 2 clears recovery state
  clearRegistrationRecovery(storage);
  assert.equal(readRegistrationRecovery(storage, () => now + 60_000), undefined);

  // Expired recovery state is discarded
  writeRegistrationRecovery("RIO369", storage, () => now);
  now += registrationRecoveryTtlMs + 1;
  assert.equal(readRegistrationRecovery(storage, () => now), undefined);
  assert.equal(storage.getItem(registrationRecoveryStorageKey), null);
});

test("registration recovery rejects invalid IDs and malformed storage payloads", () => {
  const storage = memoryStorage();
  assert.equal(writeRegistrationRecovery("INVALID", storage), undefined);
  assert.equal(storage.getItem(registrationRecoveryStorageKey), null);

  storage.setItem(registrationRecoveryStorageKey, JSON.stringify({ publicId: "BAD", expiresAtMs: Date.now() + 10_000 }));
  assert.equal(readRegistrationRecovery(storage), undefined);
  assert.equal(storage.getItem(registrationRecoveryStorageKey), null);
});

test("scaledThumbnailSize bounds large camera photos to 320px while preserving aspect ratio", () => {
  assert.deepEqual(scaledThumbnailSize(4000, 3000, 320), { width: 320, height: 240 });
  assert.deepEqual(scaledThumbnailSize(3000, 4000, 320), { width: 240, height: 320 });
  assert.deepEqual(scaledThumbnailSize(200, 150, 320), { width: 200, height: 150 });
  assert.deepEqual(scaledThumbnailSize(7008, 4672, 320), { width: 320, height: 213 });
});

test("createPhotoThumbnail falls back safely when DOM/ImageBitmap is unavailable", async () => {
  const originalCreateObjectURL = URL.createObjectURL;
  let created = 0;
  URL.createObjectURL = () => {
    created += 1;
    return `blob:mock-${created}`;
  };
  try {
    const file = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], "kolam.jpg", { type: "image/jpeg" });
    const url = await createPhotoThumbnail(file);
    assert.equal(url, "blob:mock-1");
    assert.equal(file.size, 4);
  } finally {
    URL.createObjectURL = originalCreateObjectURL;
  }
});

test("arePhotoFilesIdentical skips reading buffers when sizes differ and hashes sequentially when sizes match", async () => {
  let firstRead = false;
  let secondRead = false;
  const small = {
    size: 4,
    arrayBuffer: async () => {
      firstRead = true;
      return new Uint8Array([1, 2, 3, 4]).buffer;
    },
  };
  const large = {
    size: 8,
    arrayBuffer: async () => {
      secondRead = true;
      return new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]).buffer;
    },
  };
  assert.equal(await arePhotoFilesIdentical(small, large), false);
  assert.equal(firstRead, false);
  assert.equal(secondRead, false);

  // Same size, different bytes -> sequential reads (first completes before second starts)
  let activeReads = 0;
  let maxConcurrentReads = 0;
  const makeTracked = (bytes) => ({
    size: bytes.length,
    arrayBuffer: async () => {
      activeReads += 1;
      maxConcurrentReads = Math.max(maxConcurrentReads, activeReads);
      await Promise.resolve();
      activeReads -= 1;
      return new Uint8Array(bytes).buffer;
    },
  });
  assert.equal(await arePhotoFilesIdentical(makeTracked([1, 2, 3, 4]), makeTracked([1, 2, 3, 5])), false);
  assert.equal(maxConcurrentReads, 1);

  assert.equal(await arePhotoFilesIdentical(makeTracked([1, 2, 3, 4]), makeTracked([1, 2, 3, 4])), true);
  assert.equal(maxConcurrentReads, 1);
});

test("createPhotoThumbnail uses resizeWidth options, falls back when unsupported, and cleans up bitmap and canvas", async () => {
  const originalWindow = globalThis.window;
  const originalDocument = globalThis.document;
  const originalCreateImageBitmap = globalThis.createImageBitmap;
  const originalCreateObjectURL = URL.createObjectURL;

  let bitmapCalls = [];
  let closedCount = 0;
  let throwOnOptions = false;
  let lastCanvas = null;
  let createdUrls = 0;

  globalThis.window = {};
  globalThis.createImageBitmap = async (_file, options) => {
    bitmapCalls.push(options ?? null);
    if (options && throwOnOptions) {
      throw new TypeError("options unsupported");
    }
    return {
      width: options ? 320 : 4000,
      height: options ? 240 : 3000,
      close: () => {
        closedCount += 1;
      },
    };
  };
  globalThis.document = {
    createElement: (tag) => {
      assert.equal(tag, "canvas");
      lastCanvas = {
        width: 0,
        height: 0,
        getContext: () => ({ drawImage: () => {} }),
        toBlob: (cb) => cb(new Blob(["thumb"], { type: "image/jpeg" })),
      };
      return lastCanvas;
    },
  };
  URL.createObjectURL = () => `blob:thumb-${++createdUrls}`;

  try {
    const rawBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const file = new File([rawBytes], "large-kolam.jpg", { type: "image/jpeg" });

    // Supported browser: uses resizeWidth + resizeQuality and cleans up bitmap and canvas
    const url1 = await createPhotoThumbnail(file, 320);
    assert.equal(url1, "blob:thumb-1");
    assert.deepEqual(bitmapCalls[0], { resizeWidth: 320, resizeQuality: "medium" });
    assert.equal(closedCount, 1);
    assert.equal(lastCanvas.width, 0);
    assert.equal(lastCanvas.height, 0);
    assert.equal(file.size, rawBytes.length);

    // Unsupported options fallback: retries 1-arg createImageBitmap and still cleans up
    throwOnOptions = true;
    bitmapCalls = [];
    const url2 = await createPhotoThumbnail(file, 320);
    assert.equal(url2, "blob:thumb-2");
    assert.deepEqual(bitmapCalls, [{ resizeWidth: 320, resizeQuality: "medium" }, null]);
    assert.equal(closedCount, 2);
    assert.equal(lastCanvas.width, 0);
    assert.equal(lastCanvas.height, 0);
  } finally {
    globalThis.window = originalWindow;
    globalThis.document = originalDocument;
    globalThis.createImageBitmap = originalCreateImageBitmap;
    URL.createObjectURL = originalCreateObjectURL;
  }
});
