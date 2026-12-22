import assert from "node:assert/strict";
import { test } from "node:test";
import {
  clearThankYouConfirmation,
  formatConfirmationReceiptText,
  isValidThankYouConfirmation,
  readThankYouConfirmation,
  thankYouStorageKey,
  thankYouTtlMs,
  writeThankYouConfirmation,
} from "../lib/thank-you-handoff.ts";

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, value),
    removeItem: (key) => map.delete(key),
  };
}

test("thank-you handoff stores confirmation, survives refresh within TTL, and clears cleanly", () => {
  const storage = memoryStorage();
  clearThankYouConfirmation(storage);

  let now = 1_700_000_000_000;
  const written = writeThankYouConfirmation(
    {
      publicId: "RIO241",
      submissionId: "RIO241-W1-01",
      returningCode: "RIO241.secret-proof",
      week: 1,
      remaining: 1,
      returning: false,
      final: false,
    },
    storage,
    () => now,
  );

  assert.equal(written.publicId, "RIO241");
  assert.equal(written.submissionId, "RIO241-W1-01");
  assert.equal(written.returningCode, "RIO241.secret-proof");
  assert.equal(readThankYouConfirmation(storage, () => now)?.publicId, "RIO241");

  const receipt = formatConfirmationReceiptText(written);
  assert.match(receipt, /Registration ID: RIO241/);
  assert.match(receipt, /Submission ID: RIO241-W1-01/);
  assert.match(receipt, /Private Returning Code: RIO241\.secret-proof/);

  // Expired handoff is rejected and removed
  now += thankYouTtlMs + 1;
  assert.equal(readThankYouConfirmation(storage, () => now), undefined);
  assert.equal(storage.getItem(thankYouStorageKey), null);
});

test("thank-you handoff rejects missing or malformed confirmation payloads", () => {
  const storage = memoryStorage();
  clearThankYouConfirmation(storage);

  assert.equal(readThankYouConfirmation(storage), undefined);
  assert.equal(isValidThankYouConfirmation(null), false);
  assert.equal(isValidThankYouConfirmation({ publicId: "BAD", submissionId: "RIO241-W1-01" }), false);
  assert.equal(isValidThankYouConfirmation({ publicId: "RIO241", submissionId: "BAD" }), false);

  storage.setItem(thankYouStorageKey, JSON.stringify({ publicId: "RIO241", submissionId: "INVALID" }));
  assert.equal(readThankYouConfirmation(storage), undefined);
  assert.equal(storage.getItem(thankYouStorageKey), null);
});
