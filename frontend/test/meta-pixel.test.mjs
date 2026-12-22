import assert from "node:assert/strict";
import { test } from "node:test";
import {
  adConsentStorageKey,
  clarityConsentStorageKey,
  createLeadTracker,
  createPageViewTracker,
  hasAdTrackingConsent,
  initializeMetaPixel,
  isMetaPixelAuthorized,
  metaPixelId,
  revokeMetaPixel,
} from "../lib/meta-pixel.ts";

const prodOrigin = "https://event.riochildrenshospital.com";

test("authorization allows eligible production competition routes unless declined", () => {
  const absent = new Map();
  assert.equal(isMetaPixelAuthorized({ origin: prodOrigin, pathname: "/" }), true);
  assert.equal(isMetaPixelAuthorized({ origin: prodOrigin, pathname: "/registration" }), true);
  assert.equal(isMetaPixelAuthorized({ origin: prodOrigin, pathname: "/thank-you" }), true);
  assert.equal(
    hasAdTrackingConsent((k) => absent.get(k) ?? null, { origin: prodOrigin, pathname: "/registration" }),
    true,
  );

  // Ineligible origins and paths are blocked
  assert.equal(isMetaPixelAuthorized({ origin: "http://127.0.0.1:3000", pathname: "/" }), false);
  assert.equal(isMetaPixelAuthorized({ origin: prodOrigin, pathname: "/admin" }), false);

  // Explicit opt-out or Clarity-only consent is respected
  const declined = new Map([[adConsentStorageKey, "declined"]]);
  assert.equal(
    hasAdTrackingConsent((k) => declined.get(k) ?? null, { origin: prodOrigin, pathname: "/" }),
    false,
  );
  const onlyClarity = new Map([[clarityConsentStorageKey, "allowed"]]);
  assert.equal(hasAdTrackingConsent((k) => onlyClarity.get(k) ?? null), false);
});

test("Pixel initializes once with grant -> init and tracks PageView once per eligible navigation", () => {
  const target = {};
  const loadedScripts = [];

  assert.equal(
    initializeMetaPixel(target, (src) => loadedScripts.push(src), () => true),
    true,
  );
  assert.equal(
    initializeMetaPixel(target, (src) => loadedScripts.push(src), () => true),
    true,
  );

  assert.deepEqual(loadedScripts, ["https://connect.facebook.net/en_US/fbevents.js"]);
  assert.deepEqual(target.fbq.queue, [
    ["consent", "grant"],
    ["init", metaPixelId],
    ["consent", "grant"],
  ]);

  const pageViews = [];
  const pvTracker = createPageViewTracker({
    isAuthorized: (path) => isMetaPixelAuthorized({ origin: prodOrigin, pathname: path }),
    getFbq: () => (...args) => pageViews.push(args),
  });

  // Landing -> re-render -> Registration -> re-render -> Thank You
  assert.equal(pvTracker.trackPageView("/"), true);
  assert.equal(pvTracker.trackPageView("/"), false);
  assert.equal(pvTracker.trackPageView("/registration"), true);
  assert.equal(pvTracker.trackPageView("/registration"), false);
  assert.equal(pvTracker.trackPageView("/thank-you"), true);
  assert.equal(pvTracker.trackPageView("/admin"), false);

  assert.deepEqual(pageViews, [
    ["track", "PageView"],
    ["track", "PageView"],
    ["track", "PageView"],
  ]);
});

test("Lead fires once per confirmed submission with zero PII and blocks failed/duplicate/declined attempts", () => {
  const map = new Map();
  const storage = {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, value),
  };
  const fbqCalls = [];
  const tracker = createLeadTracker({
    hasConsent: () => hasAdTrackingConsent((k) => map.get(k) ?? null, { origin: prodOrigin, pathname: "/registration" }),
    getFbq: () => (...args) => fbqCalls.push(args),
    storage,
  });

  // Unconfirmed or failed submission never fires Lead
  assert.equal(tracker.trackLead(undefined), false);
  assert.equal(tracker.trackLead(""), false);
  assert.equal(fbqCalls.length, 0);

  // Confirmed submission fires Lead once with no PII
  assert.equal(tracker.trackLead("RIO241-W1-01"), true);
  assert.equal(tracker.trackLead("RIO241-W1-01"), false);

  // Remount / back navigation deduplicates via sessionStorage
  const remountedTracker = createLeadTracker({
    hasConsent: () => hasAdTrackingConsent((k) => map.get(k) ?? null, { origin: prodOrigin, pathname: "/registration" }),
    getFbq: () => (...args) => fbqCalls.push(args),
    storage,
  });
  assert.equal(remountedTracker.trackLead("RIO241-W1-01"), false);
  assert.deepEqual(fbqCalls, [["track", "Lead"]]);

  // Declined preference blocks subsequent Lead
  map.set(adConsentStorageKey, "declined");
  assert.equal(remountedTracker.trackLead("RIO241-W1-02"), false);
  assert.deepEqual(fbqCalls, [["track", "Lead"]]);
});

test("revoking and re-authorizing preserves Pixel instance without reloading script", () => {
  let authorized = true;
  const target = {};
  const loadedScripts = [];

  assert.equal(
    initializeMetaPixel(target, (src) => loadedScripts.push(src), () => authorized),
    true,
  );

  const calls = [];
  const stubFbq = target.fbq;
  target.fbq = (...args) => {
    calls.push(args);
    return stubFbq(...args);
  };
  target._fbq = target.fbq;

  authorized = false;
  revokeMetaPixel(target);
  assert.equal(typeof target.fbq, "function");

  authorized = true;
  assert.equal(
    initializeMetaPixel(target, (src) => loadedScripts.push(src), () => authorized),
    true,
  );
  assert.equal(loadedScripts.length, 1);
  assert.deepEqual(calls, [
    ["consent", "revoke"],
    ["consent", "grant"],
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
