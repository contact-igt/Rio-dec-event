export const legacyParticipantId = /^RIO-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const registrationId = /^RIO(?:00[1-9]|0[1-9][0-9]|[1-9][0-9]{2,18})$/;

export function isParticipantId(value: unknown): value is string {
  return typeof value === "string" && value === value.trim() && (registrationId.test(value) || legacyParticipantId.test(value));
}
