"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import {
  adConsentUpdatedEvent,
  createPageViewTracker,
  initializeMetaPixel,
  isMetaPixelAuthorized,
  readAdConsent,
  revokeMetaPixel,
} from "../lib/meta-pixel";

const scriptId = "rio-meta-pixel-script";

function currentAuthorization(pathname: string): boolean {
  if (typeof window === "undefined") return false;
  return isMetaPixelAuthorized({
    origin: window.location.origin,
    pathname,
    consent: readAdConsent((key) => localStorage.getItem(key)),
  });
}

function startMetaPixel(pathname: string): boolean {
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
    () => currentAuthorization(pathname),
  );
}

export function MetaPixelConsent() {
  const pathname = usePathname() || "/";
  const pageViewTracker = useRef(
    createPageViewTracker({
      isAuthorized: (path) => currentAuthorization(path),
      getFbq: () => (window as { fbq?: (...args: unknown[]) => void }).fbq,
    }),
  );

  useEffect(() => {
    const syncState = () => {
      if (currentAuthorization(pathname)) {
        if (startMetaPixel(pathname)) {
          pageViewTracker.current.trackPageView(pathname);
        }
      } else {
        pageViewTracker.current.reset();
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
  }, [pathname]);

  return null;
}
