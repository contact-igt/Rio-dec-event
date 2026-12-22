import assert from "node:assert/strict";
import { test } from "node:test";
import {
  adConsentStorageKey,
  clarityConsentStorageKey,
  createLeadTracker,
  hasAdTrackingConsent,
  initializeMetaPixel,
  metaPixelId,
  readAdConsent,
  revokeMetaPixel,
  saveAdConsent,
} from "../lib/meta-pixel.ts";

test("initial consent absent or declined keeps Meta Pixel disabled and blocks Lead", () => {
  const absent = new Map();
  assert.equal(hasAdTrackingConsent((k) => absent.get(k) ?? null), false);

  const onlyClarity = new Map([[clarityConsentStorageKey, "allowed"]]);
  assert.equal(hasAdTrackingConsent((k) => onlyClarity.get(k) ?? null), false);

  const declined = new Map([[adConsentStorageKey, "declined"]]);
  assert.equal(hasAdTrackingConsent((k) => declined.get(k) ?? null), false);

  const target = {};
  const loadedScripts = [];
  assert.equal(
    initializeMetaPixel(target, (src) => loadedScripts.push(src), () => hasAdTrackingConsent((k) => declined.get(k) ?? null)),
    false,
  );
  assert.equal(loadedScripts.length, 0);
  assert.equal(target.fbq, undefined);

  const fbqCalls = [];
  const tracker = createLeadTracker({
    hasConsent: () => hasAdTrackingConsent((k) => declined.get(k) ?? null),
    getFbq: () => (...args) => fbqCalls.push(args),
  });
  assert.equal(tracker.trackLead("RIO001-W1-01"), false);
  assert.equal(fbqCalls.length, 0);
});

test("consent granted initializes Pixel once with grant -> init -> PageView and fires Lead once with zero PII", () => {
  const store = new Map([[adConsentStorageKey, "allowed"]]);
  const target = {};
  const loadedScripts = [];

  assert.equal(
    initializeMetaPixel(target, (src) => loadedScripts.push(src), () => hasAdTrackingConsent((k) => store.get(k) ?? null)),
    true,
  );
  // Repeated init does not reload script or duplicate init/PageView
  assert.equal(
    initializeMetaPixel(target, (src) => loadedScripts.push(src), () => hasAdTrackingConsent((k) => store.get(k) ?? null)),
    true,
  );

  assert.deepEqual(loadedScripts, ["https://connect.facebook.net/en_US/fbevents.js"]);
  assert.deepEqual(target.fbq.queue, [
    ["consent", "grant"],
    ["init", metaPixelId],
    ["track", "PageView"],
    ["consent", "grant"],
  ]);

  const fbqCalls = [];
  const tracker = createLeadTracker({
    hasConsent: () => hasAdTrackingConsent((k) => store.get(k) ?? null),
    getFbq: () => (...args) => fbqCalls.push(args),
  });

  // Unconfirmed/failed submission never fires Lead
  assert.equal(tracker.trackLead(undefined), false);
  assert.equal(tracker.trackLead(""), false);
  assert.equal(fbqCalls.length, 0);

  // Confirmed submission fires Lead once with no participant identifiers
  assert.equal(tracker.trackLead("RIO001-W1-01"), true);
  assert.equal(tracker.trackLead("RIO001-W1-01"), false);
  assert.deepEqual(fbqCalls, [["track", "Lead"]]);
});

test("same-tab consent granted -> withdrawn -> re-granted preserves Pixel instance and avoids duplicate PageView", () => {
  let consent = "allowed";
  const target = {};
  const loadedScripts = [];

  assert.equal(
    initializeMetaPixel(target, (src) => loadedScripts.push(src), () => consent === "allowed"),
    true,
  );

  const calls = [];
  const stubFbq = target.fbq;
  target.fbq = (...args) => {
    calls.push(args);
    return stubFbq(...args);
  };
  target._fbq = target.fbq;

  const tracker = createLeadTracker({
    hasConsent: () => consent === "allowed",
    getFbq: () => target.fbq,
  });

  // 1. Withdraw consent in same tab
  consent = "declined";
  revokeMetaPixel(target);
  assert.equal(typeof target.fbq, "function");
  assert.equal(target._fbq, target.fbq);
  assert.equal(tracker.trackLead("RIO001-W1-02"), false);

  // 2. Re-grant consent in same tab without reloading
  consent = "allowed";
  assert.equal(
    initializeMetaPixel(target, (src) => loadedScripts.push(src), () => consent === "allowed"),
    true,
  );

  // Script is not loaded twice, PageView is not duplicated, and Lead works on the preserved Pixel instance
  assert.equal(loadedScripts.length, 1);
  assert.equal(tracker.trackLead("RIO001-W1-03"), true);
  assert.deepEqual(calls, [
    ["consent", "revoke"],
    ["consent", "grant"],
    ["track", "Lead"],
  ]);
});

test("registration succeeds when Meta Pixel script is blocked or throws", () => {
  const blockedTracker = createLeadTracker({
    hasConsent: () => true,
    getFbq: () => undefined,
  });
  assert.equal(blockedTracker.trackLead("RIO001-W1-04"), false);

  const throwingTracker = createLeadTracker({
    hasConsent: () => true,
    getFbq: () => () => { throw new Error("Blocked by client"); },
  });
  assert.equal(throwingTracker.trackLead("RIO001-W1-05"), false);
});

test("saveAdConsent updates ad consent storage and dispatches update without affecting Clarity consent", () => {
  const store = new Map([[clarityConsentStorageKey, "allowed"]]);
  let events = 0;

  saveAdConsent("allowed", (k, v) => store.set(k, v), () => { events += 1; });
  assert.equal(readAdConsent((k) => store.get(k) ?? null), "allowed");
  assert.equal(hasAdTrackingConsent((k) => store.get(k) ?? null), true);
  assert.equal(store.get(clarityConsentStorageKey), "allowed");
  assert.equal(events, 1);

  saveAdConsent("declined", (k, v) => store.set(k, v), () => { events += 1; });
  assert.equal(readAdConsent((k) => store.get(k) ?? null), "declined");
  assert.equal(hasAdTrackingConsent((k) => store.get(k) ?? null), false);
  assert.equal(events, 2);
});

test("sessionStorage Lead deduplication prevents duplicate Lead across remount or back navigation", () => {
  const map = new Map();
  const storage = {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, value),
  };
  const fbqCalls = [];
  const tracker1 = createLeadTracker({
    hasConsent: () => true,
    getFbq: () => (...args) => fbqCalls.push(args),
    storage,
  });
  assert.equal(tracker1.trackLead("RIO241-W1-01"), true);

  const tracker2 = createLeadTracker({
    hasConsent: () => true,
    getFbq: () => (...args) => fbqCalls.push(args),
    storage,
  });
  assert.equal(tracker2.trackLead("RIO241-W1-01"), false);
  assert.deepEqual(fbqCalls, [["track", "Lead"]]);
});
