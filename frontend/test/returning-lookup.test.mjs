import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  clearVerificationIssues,
  duplicateRegistrationSimpleMessage,
  duplicateRegistrationWorkflowMessage,
  isReturningVerificationPending,
  matchesVerifiedMember,
  resolveDuplicateRegistrationError,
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

test("duplicate registration error shows returning-flow button only for confirmed ALREADY_REGISTERED 409", () => {
  const confirmed = resolveDuplicateRegistrationError({
    status: 409,
    code: "ALREADY_REGISTERED",
    workflow: true,
  });
  assert.deepEqual(confirmed, {
    isDuplicate: true,
    showReturningAction: true,
    message: duplicateRegistrationWorkflowMessage,
  });
  assert.doesNotMatch(confirmed.message, /returning code/i);

  const simple = resolveDuplicateRegistrationError({
    status: 409,
    code: "ALREADY_REGISTERED",
    workflow: false,
  });
  assert.deepEqual(simple, {
    isDuplicate: true,
    showReturningAction: false,
    message: duplicateRegistrationSimpleMessage,
  });

  // Unrelated 409 responses must not be mapped to "already registered"
  assert.equal(resolveDuplicateRegistrationError({ status: 409, code: "ROUND_CLOSED", workflow: true }), undefined);
  assert.equal(resolveDuplicateRegistrationError({ status: 409, code: "REGISTRATION_NOT_COMPLETED", workflow: true }), undefined);
  assert.equal(resolveDuplicateRegistrationError({ status: 409, code: undefined, workflow: false }), undefined);
  assert.equal(resolveDuplicateRegistrationError({ status: 500, code: "ALREADY_REGISTERED", workflow: true }), undefined);
});

test("registration UI wires Submit Another Kolam button and Tamil duplicate copy without returning codes", () => {
  const registrationSource = readFileSync(new URL("../app/registration.tsx", import.meta.url), "utf8");
  const copySource = readFileSync(new URL("../app/registration-copy.tsx", import.meta.url), "utf8");

  assert.match(registrationSource, /duplicateRegistered && workflow && !returning/);
  assert.match(registrationSource, /<RegistrationText text="Submit Another Kolam" \/>/);
  assert.match(registrationSource, /changeMode\(\);/);
  assert.ok(copySource.includes(duplicateRegistrationWorkflowMessage));
  assert.ok(
    copySource.includes(
      "இந்த WhatsApp எண் ஏற்கனவே பதிவு செய்யப்பட்டுள்ளது. நீங்கள் மேலும் ஒரு கோலத்தைச் சமர்ப்பிக்க விரும்பினால், கீழே உள்ள பொத்தானைக் கிளிக் செய்யவும்.",
    ),
  );
});
