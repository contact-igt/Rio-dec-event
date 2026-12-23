export const registrationRecoveryStorageKey = "rio-registration-recovery-v1";
export const registrationRecoveryTtlMs = 15 * 60_000;

export type RegistrationRecovery = {
  publicId: string;
  savedAtMs: number;
  expiresAtMs: number;
};

export type RecoveryStorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function writeRegistrationRecovery(
  publicId: string,
  storage?: RecoveryStorageLike | null,
  now = Date.now,
): RegistrationRecovery | undefined {
  if (!/^RIO(?:00[1-9]|0[1-9][0-9]|[1-9][0-9]{2,18})$/.test(publicId)) {
    return undefined;
  }
  const savedAtMs = now();
  const payload: RegistrationRecovery = {
    publicId,
    savedAtMs,
    expiresAtMs: savedAtMs + registrationRecoveryTtlMs,
  };
  if (storage) {
    try {
      storage.setItem(registrationRecoveryStorageKey, JSON.stringify(payload));
    } catch {
      // Ignore restricted storage errors.
    }
  }
  return payload;
}

export function readRegistrationRecovery(
  storage?: RecoveryStorageLike | null,
  now = Date.now,
): RegistrationRecovery | undefined {
  if (!storage) return undefined;
  try {
    const raw = storage.getItem(registrationRecoveryStorageKey);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as Partial<RegistrationRecovery> | null;
    if (
      parsed &&
      typeof parsed.publicId === "string" &&
      /^RIO(?:00[1-9]|0[1-9][0-9]|[1-9][0-9]{2,18})$/.test(parsed.publicId) &&
      typeof parsed.savedAtMs === "number" &&
      typeof parsed.expiresAtMs === "number" &&
      parsed.expiresAtMs > now()
    ) {
      return {
        publicId: parsed.publicId,
        savedAtMs: parsed.savedAtMs,
        expiresAtMs: parsed.expiresAtMs,
      };
    }
    storage.removeItem(registrationRecoveryStorageKey);
  } catch {
    try {
      storage.removeItem(registrationRecoveryStorageKey);
    } catch {
      // Ignore restricted storage errors.
    }
  }
  return undefined;
}

export function clearRegistrationRecovery(storage?: RecoveryStorageLike | null): void {
  if (!storage) return;
  try {
    storage.removeItem(registrationRecoveryStorageKey);
  } catch {
    // Ignore restricted storage errors.
  }
}
