"use client";

import { useEffect, useState } from "react";
import {
  adConsentUpdatedEvent,
  initializeMetaPixel,
  readAdConsent,
  revokeMetaPixel,
  saveAdConsent,
  type AdConsentChoice,
} from "../lib/meta-pixel";

const scriptId = "rio-meta-pixel-script";

function startMetaPixel(): boolean {
  if (typeof window === "undefined") return false;
  return initializeMetaPixel(
    window as unknown as { fbq?: (...args: unknown[]) => void; _fbq?: (...args: unknown[]) => void },
    (src) => {
      if (document.getElementById(scriptId)) return;
      const script = document.createElement("script");
      script.id = scriptId;
      script.async = true;
      script.src = src;
      document.head.appendChild(script);
    },
    () => readAdConsent((key) => localStorage.getItem(key)) === "allowed",
  );
}

export function applyAdConsentChoice(next: AdConsentChoice): void {
  saveAdConsent(
    next,
    (key, value) => localStorage.setItem(key, value),
    () => window.dispatchEvent(new Event(adConsentUpdatedEvent)),
  );
  if (next === "allowed") {
    startMetaPixel();
  } else {
    revokeMetaPixel(window as unknown as { fbq?: (...args: unknown[]) => void; _fbq?: (...args: unknown[]) => void });
  }
}

export function MetaPixelConsent() {
  useEffect(() => {
    const syncState = () => {
      const saved = readAdConsent((key) => localStorage.getItem(key));
      if (saved === "allowed") {
        startMetaPixel();
      } else if (saved === "declined") {
        revokeMetaPixel(window as unknown as { fbq?: (...args: unknown[]) => void; _fbq?: (...args: unknown[]) => void });
      }
    };

    const timer = window.setTimeout(syncState, 0);
    window.addEventListener("storage", syncState);
    window.addEventListener(adConsentUpdatedEvent, syncState);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("storage", syncState);
      window.removeEventListener(adConsentUpdatedEvent, syncState);
    };
  }, []);

  return null;
}

export function AdConsentPreference() {
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    const sync = () => {
      setAllowed(readAdConsent((key) => localStorage.getItem(key)) === "allowed");
    };
    const timer = window.setTimeout(sync, 0);
    window.addEventListener("storage", sync);
    window.addEventListener(adConsentUpdatedEvent, sync);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("storage", sync);
      window.removeEventListener(adConsentUpdatedEvent, sync);
    };
  }, []);

  return (
    <div id="privacy-measurement" className="footer-ad-consent">
      <span>Campaign measurement: {allowed ? "Allowed" : "Off"}</span>
      <button
        type="button"
        className="text-link"
        onClick={() => applyAdConsentChoice(allowed ? "declined" : "allowed")}
      >
        {allowed ? "Withdraw consent" : "Allow measurement"}
      </button>
    </div>
  );
}
