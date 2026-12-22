export const metaPixelId = "2209604346605021";
export const adConsentStorageKey = "rio-ad-consent-v1";
export const clarityConsentStorageKey = "rio-analytics-consent-v1";
export const firedLeadsStorageKey = "rio-meta-pixel-fired-leads-v1";
export const adConsentUpdatedEvent = "rio-ad-consent-updated";

export const authorizedMetaPixelOrigins = new Set(["https://event.riochildrenshospital.com"]);
export const eligibleMetaPixelPaths = new Set(["/", "/registration", "/thank-you"]);

export type AdConsentChoice = "allowed" | "declined";

export function readAdConsent(readStorage: (key: string) => string | null): AdConsentChoice | undefined {
  try {
    const value = readStorage(adConsentStorageKey);
    if (value === "allowed" || value === "declined") return value;
  } catch {
    // Storage access can fail in restricted browser contexts; fail closed.
  }
  return undefined;
}

export function isMetaPixelAuthorized({
  origin,
  pathname,
  consent,
}: {
  origin: string;
  pathname: string;
  consent?: AdConsentChoice;
}): boolean {
  if (consent === "declined") return false;
  return authorizedMetaPixelOrigins.has(origin) && eligibleMetaPixelPaths.has(pathname);
}

export function hasAdTrackingConsent(
  readStorage: (key: string) => string | null,
  location?: { origin: string; pathname: string },
): boolean {
  const consent = readAdConsent(readStorage);
  if (consent === "declined") return false;
  if (location) {
    return isMetaPixelAuthorized({ origin: location.origin, pathname: location.pathname, consent });
  }
  return consent === "allowed";
}

type FbqFn = (...args: unknown[]) => void;

const initializedTargets = new WeakSet<object>();

export function initializeMetaPixel(
  target: { fbq?: FbqFn; _fbq?: FbqFn },
  loadScript: (src: string) => void,
  isAuthorized: () => boolean,
): boolean {
  if (!isAuthorized()) return false;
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
      initializedTargets.add(target);
      return true;
    }

    target.fbq("consent", "grant");
    if (!initializedTargets.has(target)) {
      target.fbq("init", metaPixelId);
      initializedTargets.add(target);
    }
    return true;
  } catch {
    return false;
  }
}

export function createPageViewTracker({
  isAuthorized,
  getFbq,
}: {
  isAuthorized: (pathname: string) => boolean;
  getFbq: () => FbqFn | undefined;
}) {
  let lastTrackedPath: string | undefined;
  return {
    trackPageView(pathname: string): boolean {
      if (!isAuthorized(pathname) || lastTrackedPath === pathname) {
        return false;
      }
      try {
        const fbq = getFbq();
        if (typeof fbq !== "function") return false;
        fbq("track", "PageView");
        lastTrackedPath = pathname;
        return true;
      } catch {
        return false;
      }
    },
    reset() {
      lastTrackedPath = undefined;
    },
  };
}

export function revokeMetaPixel(
  target: { fbq?: FbqFn; _fbq?: FbqFn },
): void {
  try {
    if (typeof target.fbq === "function") {
      target.fbq("consent", "revoke");
    }
  } catch {
    // Ignore errors from blocked or partially loaded Meta scripts.
  }
}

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
