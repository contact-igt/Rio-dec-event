import { isParticipantId, legacyParticipantId } from "./participant-id.js";
import type { Prisma } from "./generated/prisma/client.js";

export const legacySubmissionId = /^RIO-(?:DEMO-)?[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export function shortSubmissionId(participant: string, week: number, slot: number) {
  return isParticipantId(participant) && !legacyParticipantId.test(participant) && Number.isInteger(week) && week >= 1 && week <= 9999 && Number.isSafeInteger(slot) && slot >= 1 && slot <= 2147483647
    ? `${participant}-W${week}-${String(slot).padStart(2, "0")}` : undefined;
}

export function submissionLookup(reference: string): Prisma.SubmissionWhereInput | undefined {
  if (legacySubmissionId.test(reference)) return { publicId: reference };
  const match = /^(RIO\d{3,19})-W([1-9]\d{0,3})-(0[1-9]|[1-9]\d{1,9})$/i.exec(reference);
  if (!match || !isParticipantId(match[1].toUpperCase()) || Number(match[3]) > 2147483647) return undefined;
  return { participant: { publicId: match[1].toUpperCase() }, round: { number: Number(match[2]) }, slot: Number(match[3]) };
}

export function withSubmissionId<T extends { participant: { publicId: string }; round: { number: number }; slot: number }>(entry: T) {
  return { ...entry, submissionId: shortSubmissionId(entry.participant.publicId, entry.round.number, entry.slot) };
}
