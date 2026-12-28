import assert from "node:assert/strict";
import { test } from "node:test";
import { retryPhotoRequest } from "../app/photo-upload-retry.ts";
import { checkCopyThenOriginal, createPersonCheckCopy } from "../lib/person-check-copy.ts";
import { PhotoUploadTooSlow, photoUploadLimits, sendPhotoUpload } from "../lib/photo-upload.ts";

const url = "https://gateway.example.invalid/api/private-test/submissions";

function fakeRequests(t) {
  const requests = [];
  globalThis.location = { href: "https://site.example.invalid/" };
  globalThis.XMLHttpRequest = class {
    upload = {};
    headers = {};
    responseURL = "";
    constructor() { requests.push(this); }
    open(method, target) { this.method = method; this.target = target; }
    setRequestHeader(name, value) { this.headers[name] = value; }
    getResponseHeader(name) { return this.reply?.[name] ?? null; }
    send(body) { this.body = body; }
    abort() { this.aborted = true; }
    progress(loaded, total = 1000) { this.upload.onprogress?.({ loaded, total, lengthComputable: true }); }
    answer(status, payload, reply) {
      Object.assign(this, { status, reply, responseText: payload ? JSON.stringify(payload) : "" });
      this.onload?.();
    }
  };
  t.after(() => { delete globalThis.XMLHttpRequest; delete globalThis.location; });
  t.mock.timers.enable({ apis: ["setTimeout"] });
  return requests;
}
const settle = () => new Promise((resolve) => setImmediate(resolve));

test("a slow upload that keeps moving outlives the old 60 second limit and reports progress", async (t) => {
  const requests = fakeRequests(t);
  const seen = [];
  const result = sendPhotoUpload({ url, headers: { "Idempotency-Key": "one" }, body: new Blob(["photo"]), onProgress: (percent) => seen.push(percent) });
  for (let step = 1; step <= 8; step++) {
    t.mock.timers.tick(30_000);
    requests[0].progress(step * 125);
  }
  requests[0].upload.onload();
  t.mock.timers.tick(100_000);
  requests[0].answer(201, { submissionId: "RIO001-W1-01" });
  const { response, payload } = await result;
  assert.equal(response.status, 201);
  assert.equal(payload.submissionId, "RIO001-W1-01");
  assert.deepEqual(seen, [12, 25, 37, 50, 62, 75, 87, 99, 100]);
  assert.equal(requests[0].headers["Idempotency-Key"], "one");
});

test("a stalled upload, a missing answer and a very slow upload each end with their own failure", async (t) => {
  const requests = fakeRequests(t);
  const send = () => sendPhotoUpload({ url, headers: {}, body: new Blob(["photo"]) });
  const stalled = send();
  requests[0].progress(10);
  t.mock.timers.tick(photoUploadLimits.stallMs - 1);
  requests[0].progress(10); // The same byte count is not movement.
  t.mock.timers.tick(1);
  await assert.rejects(stalled, { name: "TimeoutError" });
  assert.equal(requests[0].aborted, true);

  const unanswered = send();
  requests[1].upload.onload();
  t.mock.timers.tick(photoUploadLimits.responseMs);
  await assert.rejects(unanswered, { name: "TimeoutError" });

  const slow = send();
  for (let time = 0; time < photoUploadLimits.sendMs; time += 10_000) {
    requests[2].progress(time / 1000 + 1);
    t.mock.timers.tick(10_000);
  }
  await assert.rejects(slow, PhotoUploadTooSlow);
  assert.ok(photoUploadLimits.sendMs < 300_000, "Railway ends uploads at five minutes");
});

test("a lost connection is retried with the same upload key and photos", async (t) => {
  const requests = fakeRequests(t);
  const body = new Blob(["both photos"]);
  const result = retryPhotoRequest(() => sendPhotoUpload({ url, headers: { "Idempotency-Key": "same" }, body }), { crossOrigin: true });
  requests[0].onerror();
  await settle();
  t.mock.timers.tick(12_000);
  await settle();
  requests[1].answer(200, { submissionId: "RIO001-W1-01" });
  assert.equal((await result).response.status, 200);
  assert.deepEqual(requests.map((request) => request.headers["Idempotency-Key"]), ["same", "same"]);
  assert.ok(requests.every((request) => request.body === body));
});

test("cancelling, redirects and busy answers behave as they did with fetch", async (t) => {
  const requests = fakeRequests(t);
  const controller = new AbortController();
  const cancelled = sendPhotoUpload({ url, headers: {}, body: new Blob(["photo"]), signal: controller.signal });
  controller.abort();
  await assert.rejects(cancelled, { name: "AbortError" });
  await assert.rejects(sendPhotoUpload({ url, headers: {}, body: new Blob([]), signal: controller.signal }), { name: "AbortError" });

  const redirected = sendPhotoUpload({ url, headers: {}, body: new Blob(["photo"]) });
  requests[1].responseURL = "https://elsewhere.example.invalid/";
  requests[1].answer(200);
  await assert.rejects(redirected, TypeError);

  const busy = sendPhotoUpload({ url, headers: {}, body: new Blob(["photo"]) });
  requests[2].answer(429, { code: "PHOTO_UPLOAD_BUSY" }, { "Retry-After": "2" });
  const { response, payload } = await busy;
  assert.equal(response.headers.get("Retry-After"), "2");
  assert.equal(payload.code, "PHOTO_UPLOAD_BUSY");
});

test("the small copy can approve a photo but never reject one on its own", async () => {
  const original = new File([new Uint8Array(1000)], "person.jpg", { type: "image/jpeg" });
  const copy = new Blob(["copy"], { type: "image/jpeg" });
  async function check(answers, small = copy) {
    const sent = [];
    const result = await checkCopyThenOriginal(original, small, async (photo) => {
      sent.push(photo === original ? "original" : "copy");
      return { response: new Response(null, { status: answers.shift() }) };
    });
    return [result.response.status, sent];
  }
  assert.deepEqual(await check([204]), [204, ["copy"]]);
  assert.deepEqual(await check([422, 204]), [204, ["copy", "original"]]);
  assert.deepEqual(await check([422, 422]), [422, ["copy", "original"]]);
  assert.deepEqual(await check([503]), [503, ["copy"]]);
  assert.deepEqual(await check([422], original), [422, ["original"]]);
  assert.equal(await createPersonCheckCopy(original), original, "the original is used when the browser cannot resize");
});
