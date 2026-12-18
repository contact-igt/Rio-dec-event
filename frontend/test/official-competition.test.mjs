import assert from "node:assert/strict";
import { test } from "node:test";
import { isOfficialCompetition, officialRegistrationAllowed } from "../lib/official-competition.ts";

const id = "1ebdf910-36fe-48e5-b5eb-3374c19789fd";
const other = "8a2bd9fe-22a9-4efa-bcbc-ca1055a1499c";
const event = { id, officialSeason:true, reusable:true, demo:false, active:true, registrationOpen:true };

test("only a snapshot marked as the official season is eligible for public results", () => {
  assert.equal(isOfficialCompetition(event), true);
  assert.equal(isOfficialCompetition({ ...event, active:false }), true);
  assert.equal(isOfficialCompetition({ ...event, id:other, officialSeason:undefined }), false);
  assert.equal(isOfficialCompetition({ ...event, demo:true }), false);
  assert.equal(isOfficialCompetition({ ...event, officialSeason:false }), false);
  assert.equal(isOfficialCompetition({ ...event, id:"not-a-uuid" }), false);
});

test("public registration and returning lookup fail closed outside the approved competition", () => {
  assert.equal(officialRegistrationAllowed(event, "registrations", { competitionId:id }), true);
  for (const rejected of [{}, { competitionId:other }, null]) {
    assert.equal(officialRegistrationAllowed(event, "registrations", rejected), false);
  }
  assert.equal(officialRegistrationAllowed({ ...event, officialSeason:undefined }, "member-status", {}), false);
  assert.equal(officialRegistrationAllowed(event, "member-status", { competitionId:other }), false);
  assert.equal(officialRegistrationAllowed({ ...event, active:false }, "member-status", {}), false);
  assert.equal(officialRegistrationAllowed(event, "member-status", { profile:{} }), false);
  const final = { ...event, registrationOpen:false, finalSubmissionOpen:true };
  assert.equal(officialRegistrationAllowed(final, "registrations", { competitionId:id }), false);
  assert.equal(officialRegistrationAllowed(final, "member-status", {}), true);
});
