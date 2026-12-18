import assert from "node:assert/strict";
import { test } from "node:test";
import { retryPhotoRequest } from "../app/photo-upload-retry.ts";

const reply = (status, code, retryAfter) => ({
  response: new Response(null, { status, headers: retryAfter ? { "Retry-After": retryAfter } : {} }),
  payload: code ? { code } : undefined,
});

test("paces bounded photo retries and preserves the successful result", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let attempts = 0;
  const waiting = [];
  const response = retryPhotoRequest(async () => ++attempts <= 2
    ? reply(429, "PHOTO_UPLOAD_BUSY", "2") : reply(201), {
    onWait: (value) => waiting.push(value),
  });
  await Promise.resolve();
  t.mock.timers.tick(1999);
  assert.equal(attempts, 1);
  t.mock.timers.tick(2100);
  await Promise.resolve();
  await Promise.resolve();
  t.mock.timers.tick(6000);
  assert.equal((await response).response.status, 201);
  assert.equal(attempts, 3);
  assert.deepEqual(waiting, [true, false, true, false]);
});

test("keeps authentication, quotas and long server wait hints outside automatic retry", async () => {
  for (const candidate of [
    reply(429, "RATE_LIMITED", "2"), reply(429, "PHOTO_UPLOAD_BUSY", "45"),
    reply(401, "PARTICIPANT_AUTH_REQUIRED"), reply(409, "DAILY_LIMIT_REACHED"),
    reply(429),
  ]) {
    let attempts = 0;
    const result = await retryPhotoRequest(async () => { attempts++; return candidate; });
    assert.equal(result, candidate);
    assert.equal(attempts, 1);
  }
});

test("cancels a queued photo check when the selected photo changes", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const controller = new AbortController();
  let attempts = 0;
  const result = retryPhotoRequest(async () => { attempts++; return reply(429, "PHOTO_UPLOAD_BUSY"); }, {
    signal: controller.signal,
  });
  await Promise.resolve();
  controller.abort();
  await assert.rejects(result, { name: "AbortError" });
  t.mock.timers.tick(60_000);
  assert.equal(attempts, 1);
});

test("gives an unreadable hosted gateway response one conservative retry", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let attempts = 0;
  const result = retryPhotoRequest(async () => { attempts++; throw new TypeError("Failed to fetch"); }, {
    crossOrigin: true,
  });
  const rejected = assert.rejects(result, TypeError);
  await Promise.resolve();
  t.mock.timers.tick(9999);
  assert.equal(attempts, 1);
  t.mock.timers.tick(2100);
  await rejected;
  assert.equal(attempts, 2);
});

test("stops after three retries even when the gateway stays busy", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let attempts = 0;
  const busy = reply(429);
  const response = retryPhotoRequest(async () => { attempts++; return busy; }, { crossOrigin: true });
  for (let retry = 0; retry < 3; retry++) {
    await Promise.resolve();
    await Promise.resolve();
    t.mock.timers.tick(12_000);
  }
  assert.equal(await response, busy);
  assert.equal(attempts, 4);
});
