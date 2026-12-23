export type VerifiedMemberMatch = {
  mobile: string;
  registrationId: string;
  publicId?: string;
  remaining: number | null;
};

export function isReturningVerificationPending({
  submissionWindowClosed,
  workflow,
  mobile,
  isReturning,
  lookupRegistrationId,
  hasVerifiedMember,
  hasLookupError,
  registeredParticipantId,
  publicId,
}: {
  submissionWindowClosed: boolean;
  workflow: boolean;
  mobile: string;
  isReturning: boolean;
  lookupRegistrationId: string;
  hasVerifiedMember: boolean;
  hasLookupError: boolean;
  registeredParticipantId?: string;
  publicId?: string;
}): boolean {
  return Boolean(
    !submissionWindowClosed &&
    workflow &&
    mobile &&
    (!isReturning || lookupRegistrationId) &&
    !hasVerifiedMember &&
    !hasLookupError &&
    !registeredParticipantId &&
    !publicId,
  );
}

export function matchesVerifiedMember<T extends VerifiedMemberMatch>(
  member: T | undefined,
  expected: { mobile: string; registrationId: string },
): T | undefined {
  if (!member) return undefined;
  if (member.mobile !== expected.mobile) return undefined;
  if (member.registrationId !== expected.registrationId) return undefined;
  return member;
}

export function clearVerificationIssues<T extends { registrationId?: string; whatsapp?: string }>(
  issues: T,
): T {
  if (issues.registrationId === undefined && issues.whatsapp === undefined) {
    return issues;
  }
  const next = { ...issues };
  delete next.registrationId;
  delete next.whatsapp;
  return next;
}
