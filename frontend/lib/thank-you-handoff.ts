export const thankYouStorageKey = "rio-thank-you-confirmation-v1";
export const thankYouTtlMs = 15 * 60_000;

export type ThankYouConfirmation = {
  publicId: string;
  submissionId: string;
  returningCode?: string;
  week?: number;
  remaining?: number;
  returning: boolean;
  final: boolean;
  confirmedAtMs: number;
  expiresAtMs: number;
};

let inMemoryConfirmation: ThankYouConfirmation | undefined;

export type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function buildThankYouConfirmation(
  input: Omit<ThankYouConfirmation, "confirmedAtMs" | "expiresAtMs">,
  now = Date.now,
): ThankYouConfirmation {
  const confirmedAtMs = now();
  return {
    ...input,
    confirmedAtMs,
    expiresAtMs: confirmedAtMs + thankYouTtlMs,
  };
}

export function isValidThankYouConfirmation(
  value: unknown,
  now = Date.now,
): value is ThankYouConfirmation {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.publicId === "string" &&
    /^RIO\d{3,19}$/.test(record.publicId) &&
    typeof record.submissionId === "string" &&
    record.submissionId.startsWith("RIO") &&
    (record.returningCode === undefined || typeof record.returningCode === "string") &&
    (record.week === undefined || typeof record.week === "number") &&
    (record.remaining === undefined || typeof record.remaining === "number") &&
    typeof record.returning === "boolean" &&
    typeof record.final === "boolean" &&
    typeof record.confirmedAtMs === "number" &&
    typeof record.expiresAtMs === "number" &&
    record.expiresAtMs > now()
  );
}

export function writeThankYouConfirmation(
  input: Omit<ThankYouConfirmation, "confirmedAtMs" | "expiresAtMs">,
  storage?: StorageLike | null,
  now = Date.now,
): ThankYouConfirmation {
  const payload = buildThankYouConfirmation(input, now);
  inMemoryConfirmation = payload;
  if (storage) {
    try {
      storage.setItem(thankYouStorageKey, JSON.stringify(payload));
    } catch {
      // Fall back to in-memory handoff when sessionStorage is unavailable.
    }
  }
  return payload;
}

export function readThankYouConfirmation(
  storage?: StorageLike | null,
  now = Date.now,
): ThankYouConfirmation | undefined {
  if (isValidThankYouConfirmation(inMemoryConfirmation, now)) {
    return inMemoryConfirmation;
  }
  inMemoryConfirmation = undefined;
  if (!storage) return undefined;
  try {
    const raw = storage.getItem(thankYouStorageKey);
    if (!raw) return undefined;
    const parsed: unknown = JSON.parse(raw);
    if (isValidThankYouConfirmation(parsed, now)) {
      inMemoryConfirmation = parsed;
      return parsed;
    }
    storage.removeItem(thankYouStorageKey);
  } catch {
    try {
      storage.removeItem(thankYouStorageKey);
    } catch {
      // Ignore restricted storage errors.
    }
  }
  return undefined;
}

export function clearThankYouConfirmation(storage?: StorageLike | null): void {
  inMemoryConfirmation = undefined;
  if (!storage) return;
  try {
    storage.removeItem(thankYouStorageKey);
  } catch {
    // Ignore restricted storage errors.
  }
}

export function formatConfirmationReceiptText(confirmation: ThankYouConfirmation): string {
  const lines = [
    "MANGAIYARUM MARGAZHIYUM — RIO KOLAM COMPETITION",
    "Registration & Submission Confirmation",
    "",
    `Registration ID: ${confirmation.publicId}`,
    `Submission ID: ${confirmation.submissionId}`,
  ];
  if (confirmation.returningCode) {
    lines.push(`Private Returning Code: ${confirmation.returningCode}`);
  }
  if (confirmation.week !== undefined) {
    lines.push(`Competition Week: Week ${confirmation.week}`);
  }
  if (confirmation.remaining !== undefined) {
    lines.push(`Remaining Entries This Period: ${confirmation.remaining}`);
  }
  lines.push(
    "",
    "How to use your Private Returning Code:",
    "1. Visit https://event.riochildrenshospital.com/registration",
    "2. Choose 'Submit Another Kolam' (Returning Participant).",
    "3. Enter your registered WhatsApp number and your Private Returning Code.",
    "4. Keep your Private Returning Code private and do not share it publicly.",
  );
  return lines.join("\n");
}
