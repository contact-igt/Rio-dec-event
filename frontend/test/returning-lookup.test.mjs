import assert from "node:assert/strict";
import { test } from "node:test";
import {
  clearVerificationIssues,
  isReturningVerificationPending,
  matchesVerifiedMember,
} from "../lib/returning-lookup.ts";

test("pending verification blocks submission during debounce and in-flight lookup", () => {
  assert.equal(
    isReturningVerificationPending({
      submissionWindowClosed: false,
      workflow: true,
      mobile: "+919876543210",
      isReturning: true,
      lookupRegistrationId: "RIO139",
      hasVerifiedMember: false,
      hasLookupError: false,
    }),
    true,
  );

  // Incomplete Registration ID does not start lookup yet
  assert.equal(
    isReturningVerificationPending({
      submissionWindowClosed: false,
      workflow: true,
      mobile: "+919876543210",
      isReturning: true,
      lookupRegistrationId: "",
      hasVerifiedMember: false,
      hasLookupError: false,
    }),
    false,
  );
});

test("successful verification clears stale registrationId and whatsapp errors", () => {
  const stale = {
    registrationId: "Wait for your Registration ID to be verified, then submit again.",
    whatsapp: "Enter your WhatsApp number again so availability can be checked.",
    "photo-1": "Choose a Kolam Photo.",
  };

  const cleared = clearVerificationIssues(stale);
  assert.equal(cleared.registrationId, undefined);
  assert.equal(cleared.whatsapp, undefined);
  assert.equal(cleared["photo-1"], "Choose a Kolam Photo.");

  assert.equal(
    isReturningVerificationPending({
      submissionWindowClosed: false,
      workflow: true,
      mobile: "+919876543210",
      isReturning: true,
      lookupRegistrationId: "RIO139",
      hasVerifiedMember: true,
      hasLookupError: false,
    }),
    false,
  );
});

test("failed verification stops pending state and keeps member unverified", () => {
  assert.equal(
    isReturningVerificationPending({
      submissionWindowClosed: false,
      workflow: true,
      mobile: "+919876543210",
      isReturning: true,
      lookupRegistrationId: "RIO139",
      hasVerifiedMember: false,
      hasLookupError: true,
    }),
    false,
  );
});

test("rapid input changes reject stale or out-of-order member-status responses", () => {
  const staleResponse = {
    mobile: "+919876543210",
    registrationId: "RIO139",
    publicId: "RIO139",
    remaining: 1,
  };

  // User changed Registration ID to RIO140 while RIO139 response was in flight
  assert.equal(
    matchesVerifiedMember(staleResponse, { mobile: "+919876543210", registrationId: "RIO140" }),
    undefined,
  );

  // User changed WhatsApp number while RIO139 response was in flight
  assert.equal(
    matchesVerifiedMember(staleResponse, { mobile: "+919876543211", registrationId: "RIO139" }),
    undefined,
  );

  // Exact match succeeds
  assert.deepEqual(
    matchesVerifiedMember(staleResponse, { mobile: "+919876543210", registrationId: "RIO139" }),
    staleResponse,
  );
});
