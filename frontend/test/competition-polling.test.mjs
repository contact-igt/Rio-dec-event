import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  advanceCompetitionDraftKey,
  reconcileCompetitionPollFailure,
} from "../lib/competition-polling.ts";

test("initial load, transient polling failure, and recovery poll do not remount RegistrationDraftProvider", () => {
  const tracker = { key: "owned", initialIdentity: undefined };
  let providerMountCount = 1;
  let currentKey = tracker.key;
  let draftState = {
    values: { fullName: "Test Participant", whatsapp: "+91 9876543210" },
    photos: [{ name: "kolam.jpg", size: 4_000_000 }, { name: "person.jpg", size: 3_500_000 }],
    submitting: true,
  };

  function applyPollKey(nextKey) {
    if (nextKey !== currentKey) {
      currentKey = nextKey;
      providerMountCount += 1;
      draftState = { values: {}, photos: [], submitting: false };
    }
  }

  const round1 = {
    reusable: true,
    active: true,
    id: "67815934-cf56-4bfe-8422-c97fd6200bdf",
    activeRound: 1,
    registrationOpen: true,
  };

  // 1. First successful competition-status response arrives while participant is interacting
  applyPollKey(advanceCompetitionDraftKey(tracker, round1));
  assert.equal(currentKey, "owned");
  assert.equal(providerMountCount, 1);
  assert.equal(draftState.photos.length, 2);
  assert.equal(draftState.submitting, true);

  // 2. Background competition-status request fails (15s poll or window focus)
  const afterFailure = reconcileCompetitionPollFailure(round1);
  assert.deepEqual(afterFailure, round1);
  applyPollKey(advanceCompetitionDraftKey(tracker, afterFailure));
  assert.equal(currentKey, "owned");
  assert.equal(providerMountCount, 1);
  assert.equal(draftState.values.fullName, "Test Participant");
  assert.equal(draftState.photos.length, 2);
  assert.equal(draftState.submitting, true);

  // 3. Subsequent successful poll for the same competition/round arrives
  applyPollKey(advanceCompetitionDraftKey(tracker, round1));
  assert.equal(currentKey, "owned");
  assert.equal(providerMountCount, 1);
  assert.equal(draftState.submitting, true);

  // 4. Genuine competition closure updates state without remounting
  const closed = { ...round1, active: false, registrationOpen: false };
  applyPollKey(advanceCompetitionDraftKey(tracker, closed));
  assert.equal(currentKey, "owned");
  assert.equal(providerMountCount, 1);

  // 5. Legitimate new round starts -> key advances and provider resets cleanly
  const round2 = { ...round1, activeRound: 2 };
  applyPollKey(advanceCompetitionDraftKey(tracker, round2));
  assert.equal(currentKey, "67815934-cf56-4bfe-8422-c97fd6200bdf:2");
  assert.equal(providerMountCount, 2);
});

test("transient failure before any reusable snapshot clears non-reusable state while keeping key stable", () => {
  assert.equal(reconcileCompetitionPollFailure(undefined), undefined);
  assert.equal(reconcileCompetitionPollFailure({ reusable: false, active: true }), undefined);

  const tracker = { key: "owned", initialIdentity: undefined };
  assert.equal(advanceCompetitionDraftKey(tracker, undefined), "owned");
});

test("competition polling and landing page wire advanceCompetitionDraftKey and error focus", () => {
  const pollingSource = readFileSync(new URL("../app/public-competition.ts", import.meta.url), "utf8");
  const landingSource = readFileSync(new URL("../app/competition-landing.tsx", import.meta.url), "utf8");
  const registrationSource = readFileSync(new URL("../app/registration.tsx", import.meta.url), "utf8");

  assert.match(pollingSource, /advanceCompetitionDraftKey\(keyTracker, next\)/);
  assert.match(pollingSource, /reconcileCompetitionPollFailure\(previous\)/);
  assert.match(pollingSource, /sequence===count/);
  assert.match(landingSource, /const draftKey = owned \? ownedDraftKey : "standard";/);
  assert.match(landingSource, /<RegistrationDraftProvider key=\{draftKey\}>/);
  assert.match(registrationSource, /\(errorSummaryRef\.current \?\? partialConfirmation\.current\)\?\.focus\(\)/);
  assert.match(registrationSource, /router\.push\("\/thank-you"\)/);
});
