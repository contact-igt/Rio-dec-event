import assert from "node:assert/strict";
import { test } from "node:test";
import { publicationReasons, unscoredStatement } from "../lib/shortlist-publication.ts";

const status = { limit: 10, pending: 0, eligible: 10, selected: [], canPublish: false, publishFrom: "2026-12-26T18:30:00.000Z" };
const reasons = (change) => publicationReasons({ ...status, ...change }, () => "27 Dec 2026, 12:00 am");

test("each blocked publication explains its own reason", () => {
  assert.match(reasons({ publishBlockers: ["PUBLICATION_DISABLED"] })[0], /^Setting off: .*RIO_EVENT_PUBLICATION_ENABLED/);
  assert.deepEqual(reasons({ publishBlockers: ["ENTRIES_PENDING"], pending: 1 }), ["Entries pending: 1 entry still needs a final score."]);
  assert.deepEqual(reasons({ publishBlockers: ["ENTRIES_PENDING"], pending: 3 }), ["Entries pending: 3 entries still need a final score."]);
  assert.deepEqual(reasons({ publishBlockers: ["DATE_NOT_REACHED"] }), ["Date not reached: publishing opens on 27 Dec 2026, 12:00 am (IST)."]);
  assert.deepEqual(reasons({ publishBlockers: ["PLACES_UNFILLED"], selected: ["a", "b"], eligible: 8 }), ["Places unfilled: 2 of 8 available places selected."]);
});

test("reasons appear together, disappear when ready and survive an older backend", () => {
  assert.equal(reasons({ publishBlockers: ["ENTRIES_PENDING", "PLACES_UNFILLED"], pending: 1 }).length, 2);
  assert.deepEqual(reasons({ publishBlockers: [], canPublish: true }), []);
  assert.deepEqual(reasons({ canPublish: true }), []);
  assert.equal(reasons({}).length, 1);
  assert.match(reasons({ publishBlockers: ["NEW_CODE"] })[0], /currently unavailable/);
});

test("unscored entries ask for a counted confirmation", () => {
  assert.equal(unscoredStatement(280), "All 280 unscored entries were reviewed and not selected.");
  assert.equal(unscoredStatement(1), "The 1 unscored entry was reviewed and not selected.");
  const blocked = { publishBlockers: ["UNSCORED_CONFIRMATION_REQUIRED"], pending: 280 };
  assert.match(reasons({ ...blocked, canConfirmUnscored: true })[0], /^Entries unscored: 280 entries have no final score\. Confirm below/);
  assert.match(reasons(blocked)[0], /once publishing opens/);
});
