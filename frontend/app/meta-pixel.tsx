"use client";

import { useEffect, useState } from "react";
import { Bilingual } from "./registration-copy";
import {
  adConsentStorageKey,
  clarityConsentStorageKey,
  initializeMetaPixel,
  readAdConsent,
  revokeMetaPixel,
  shouldShowAdConsentBanner,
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

export function MetaPixelConsent() {
  const [choice, setChoice] = useState<AdConsentChoice | undefined>(undefined);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const syncState = () => {
      const saved = readAdConsent((key) => localStorage.getItem(key));
      setChoice(saved);
      if (saved === "allowed") {
        startMetaPixel();
        setVisible(false);
        return;
      }
      if (saved === "declined") {
        revokeMetaPixel(window as unknown as { fbq?: (...args: unknown[]) => void; _fbq?: (...args: unknown[]) => void });
        setVisible(false);
        return;
      }
      const clarityConsent = (() => {
        try {
          return localStorage.getItem(clarityConsentStorageKey);
        } catch {
          return null;
        }
      })();
      if (shouldShowAdConsentBanner({ pathname: window.location.pathname, adConsent: saved, clarityConsent })) {
        setVisible(true);
      }
    };

    const timer = window.setTimeout(syncState, 0);
    window.addEventListener("storage", syncState);
    window.addEventListener("rio-analytics-consent-updated", syncState);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("storage", syncState);
      window.removeEventListener("rio-analytics-consent-updated", syncState);
    };
  }, []);

  function save(next: AdConsentChoice) {
    try {
      localStorage.setItem(adConsentStorageKey, next);
    } catch {
      // Keep choice in-memory if storage is unavailable.
    }
    setChoice(next);
    setVisible(false);
    if (next === "allowed") {
      startMetaPixel();
    } else {
      revokeMetaPixel(window as unknown as { fbq?: (...args: unknown[]) => void; _fbq?: (...args: unknown[]) => void });
    }
  }

  return (
    <>
      {!visible && choice !== undefined && (
        <button type="button" className="ad-consent-manage" onClick={() => setVisible(true)}>
          <Bilingual tamil="விளம்பர அளவீட்டு அமைப்பு">Ad consent settings</Bilingual>
        </button>
      )}
      {visible && (
        <aside className="analytics-banner" aria-labelledby="ad-measurement-heading">
          <h2 id="ad-measurement-heading"><Bilingual tamil="விருப்ப விளம்பர அளவீடு">Optional campaign measurement</Bilingual></h2>
          <p><Bilingual tamil="உங்கள் அனுமதியுடன், போட்டிப் பக்க வருகைகளையும் பதிவு நிறைவையும் மெட்டா பிக்சல் அளவிடும். தனிப்பட்ட விவரங்கள் அல்லது படங்கள் பகிரப்படாது.">
            With your permission, Meta Pixel measures competition visits and registration completions. No personal details, photos, or registration IDs are shared.
          </Bilingual></p>
          <div className="analytics-actions">
            {choice === "allowed" ? (
              <>
                <button type="button" className="button" onClick={() => save("declined")}><Bilingual tamil="அனுமதியைத் திரும்பப் பெறவும்">Withdraw consent</Bilingual></button>
                <button type="button" className="button" onClick={() => setVisible(false)}><Bilingual tamil="மூடு">Close</Bilingual></button>
              </>
            ) : (
              <>
                <button type="button" className="button" onClick={() => save("allowed")}><Bilingual tamil="அனுமதிக்கவும்">Allow measurement</Bilingual></button>
                <button type="button" className="button" onClick={() => save("declined")}><Bilingual tamil="வேண்டாம்">Decline</Bilingual></button>
              </>
            )}
          </div>
        </aside>
      )}
    </>
  );
}
