export const metaPixelId = "2209604346605021";
export const adConsentStorageKey = "rio-ad-consent-v1";
export const clarityConsentStorageKey = "rio-analytics-consent-v1";

export type AdConsentChoice = "allowed" | "declined";

export const adConsentUpdatedEvent = "rio-ad-consent-updated";

export function readAdConsent(readStorage: (key: string) => string | null): AdConsentChoice | undefined {
  try {
    const value = readStorage(adConsentStorageKey);
    if (value === "allowed" || value === "declined") return value;
  } catch {
    // Storage access can fail in restricted browser contexts; fail closed.
  }
  return undefined;
}

export function saveAdConsent(
  choice: AdConsentChoice,
  writeStorage?: (key: string, value: string) => void,
  dispatch?: () => void,
): void {
  try {
    writeStorage?.(adConsentStorageKey, choice);
  } catch {
    // Keep choice in-memory if storage is unavailable.
  }
  try {
    dispatch?.();
  } catch {
    // Ignore event dispatch errors in non-DOM environments.
  }
}

export function hasAdTrackingConsent(readStorage: (key: string) => string | null): boolean {
  // Clarity homepage analytics consent does not authorize Meta advertising tracking.
  return readAdConsent(readStorage) === "allowed";
}

type FbqFn = (...args: unknown[]) => void;

const initializedTargets = new WeakSet<object>();
const pageViewTrackedTargets = new WeakSet<object>();

export function initializeMetaPixel(
  target: { fbq?: FbqFn; _fbq?: FbqFn },
  loadScript: (src: string) => void,
  hasConsent: () => boolean,
): boolean {
  if (!hasConsent()) return false;
  try {
    if (!target.fbq) {
      const queue: FbqFn & { callMethod?: FbqFn; queue?: unknown[][]; push?: FbqFn; loaded?: boolean; version?: string } =
        (...args: unknown[]) => {
          if (queue.callMethod) queue.callMethod(...args);
          else (queue.queue ??= []).push(args);
        };
      queue.push = queue;
      queue.loaded = true;
      queue.version = "2.0";
      queue.queue = [];
      target.fbq = queue;
      target._fbq = queue;
      loadScript("https://connect.facebook.net/en_US/fbevents.js");
      target.fbq("consent", "grant");
      target.fbq("init", metaPixelId);
      target.fbq("track", "PageView");
      initializedTargets.add(target);
      pageViewTrackedTargets.add(target);
      return true;
    }

    target.fbq("consent", "grant");
    if (!initializedTargets.has(target)) {
      target.fbq("init", metaPixelId);
      initializedTargets.add(target);
    }
    if (!pageViewTrackedTargets.has(target)) {
      target.fbq("track", "PageView");
      pageViewTrackedTargets.add(target);
    }
    return true;
  } catch {
    return false;
  }
}

export function revokeMetaPixel(
  target: { fbq?: FbqFn; _fbq?: FbqFn },
): void {
  // Keep the loaded Pixel instance intact so same-tab re-consent can call consent("grant").
  try {
    if (typeof target.fbq === "function") {
      target.fbq("consent", "revoke");
    }
  } catch {
    // Ignore errors from blocked or partially loaded Meta scripts.
  }
}



export const firedLeadsStorageKey = "rio-meta-pixel-fired-leads-v1";

function readFiredLeads(storage?: Pick<Storage, "getItem"> | null): Set<string> {
  if (!storage) return new Set();
  try {
    const raw = storage.getItem(firedLeadsStorageKey);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? new Set(parsed.filter((item): item is string => typeof item === "string")) : new Set();
  } catch {
    return new Set();
  }
}

function saveFiredLead(storage: Pick<Storage, "getItem" | "setItem"> | null | undefined, submissionKey: string) {
  if (!storage) return;
  try {
    const existing = readFiredLeads(storage);
    existing.add(submissionKey);
    storage.setItem(firedLeadsStorageKey, JSON.stringify([...existing].slice(-20)));
  } catch {
    // Ignore restricted storage errors.
  }
}

export function createLeadTracker({
  hasConsent,
  getFbq,
  storage,
}: {
  hasConsent: () => boolean;
  getFbq: () => FbqFn | undefined;
  storage?: Pick<Storage, "getItem" | "setItem"> | null;
}) {
  const firedSubmissions = readFiredLeads(storage);
  return {
    trackLead(submissionKey: string | undefined): boolean {
      if (!submissionKey || !hasConsent() || firedSubmissions.has(submissionKey)) {
        return false;
      }
      try {
        const fbq = getFbq();
        if (typeof fbq !== "function") return false;
        fbq("track", "Lead");
        firedSubmissions.add(submissionKey);
        saveFiredLead(storage, submissionKey);
        return true;
      } catch {
        return false;
      }
    },
  };
}
