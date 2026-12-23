import assert from "node:assert/strict";
import { test } from "node:test";
import {
  clearRegistrationRecovery,
  readRegistrationRecovery,
  registrationRecoveryStorageKey,
  registrationRecoveryTtlMs,
  writeRegistrationRecovery,
} from "../lib/mobile-registration-recovery.ts";
import { createPhotoThumbnail, scaledThumbnailSize } from "../lib/photo-thumbnail.ts";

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
