"use client";

import { useEffect, useState } from "react";
import { Bilingual } from "./registration-copy";

const officialOrigin = "https://event.riochildrenshospital.com";
const publicAnchors = new Set(["", "#top", "#main-content", "#about", "#participate", "#rules", "#analytics-privacy"]);
const tagUrl = "https://www.clarity.ms/tag/zv0nmwgzi8";
const tagId = "rio-clarity-tag";
type Consent = { ad_Storage: "denied"; analytics_Storage: "granted" | "denied" };
type Clarity = ((command: "consentv2", consent: Consent) => void) & { q?: unknown[][] };

const consentKey = "rio-analytics-consent-v1";
type Choice = "allowed" | "declined";
type RecorderState = Choice | "off" | "unavailable";

function readChoice(): Choice | undefined {
  try {
    const saved = localStorage.getItem(consentKey);
    if (saved === "allowed" || saved === "declined") return saved;
  } catch {
    // Storage may be unavailable. Consent then applies only to the current document.
  }
}

function saveChoice(choice: Choice) {
  try { localStorage.setItem(consentKey, choice); } catch { /* Keep the current choice in memory. */ }
  if (typeof window !== "undefined") window.dispatchEvent(new Event("rio-analytics-consent-updated"));
}

function canRecord() {
  const { origin, pathname, search, hash } = window.location;
  const referrer = document.referrer && new URL(document.referrer);
  const safeReferrer = !referrer || referrer.protocol === "https:" && referrer.origin !== officialOrigin && referrer.href === referrer.origin + "/";
  return window.top === window.self && origin === officialOrigin && pathname === "/" && !search &&
    publicAnchors.has(hash) && safeReferrer;
}

function startRecorder(onError: () => void): boolean {
  if (!canRecord()) return false;
  if (document.getElementById(tagId)) return true;
  const browser = window as Window & { clarity?: Clarity };
  if (browser.clarity) return false;
  const queue: Clarity = (...args) => { (queue.q ??= []).push(args); };
  browser.clarity = queue;
  queue("consentv2", { ad_Storage: "denied", analytics_Storage: "granted" });
  const script = document.createElement("script");
  script.id = tagId;
  script.src = tagUrl;
  script.async = true;
  script.referrerPolicy = "no-referrer";
  script.onerror = onError;
  document.head.appendChild(script);
  return true;
}

function endRecording() {
  const browser = window as Window & { clarity?: Clarity };
  try {
    browser.clarity?.("consentv2", { ad_Storage: "denied", analytics_Storage: "denied" });
  } finally {
    // Replace the document because consent denial alone may leave limited tracking active.
    window.location.reload();
  }
}

export function ClarityConsent() {
  const [choice, setChoice] = useState<RecorderState>("off");
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let disposed = false;
    function followLink() {
      const section = window.location.hash;
      if (section === "#registration" || section === "#winners") {
        window.location.replace("/registration" + section);
        return;
      }
      if (section === "#analytics-privacy") setVisible(true);
    }
    function recheckSavedChoice() {
      if (document.getElementById(tagId) && readChoice() !== "allowed") endRecording();
    }
    function changedChoice(event: StorageEvent) {
      if (event.key === consentKey || event.key === null) recheckSavedChoice();
    }
    followLink();
    window.addEventListener("hashchange", followLink);
    window.addEventListener("storage", changedChoice);
    window.addEventListener("pageshow", recheckSavedChoice);
    queueMicrotask(() => {
      if (disposed) return;
      const saved = readChoice();
      if (saved === "allowed") {
        setChoice(startRecorder(() => setChoice("unavailable")) ? "allowed" : "unavailable");
      } else if (saved === "declined") setChoice("declined");
      else if (canRecord()) setVisible(true);
    });
    return () => {
      disposed = true;
      window.removeEventListener("hashchange", followLink);
      window.removeEventListener("storage", changedChoice);
      window.removeEventListener("pageshow", recheckSavedChoice);
    };
  }, []);

  function dismiss() {
    setVisible(false);
    if (window.location.hash === "#analytics-privacy") window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }

  function allow() {
    if (!canRecord()) {
      setChoice("unavailable");
      return;
    }
    saveChoice("allowed");
    setChoice(startRecorder(() => { setChoice("unavailable"); setVisible(true); }) ? "allowed" : "unavailable");
    dismiss();
  }

  function decline() {
    saveChoice("declined");
    setChoice("declined");
    dismiss();
    if (document.getElementById(tagId)) endRecording();
  }

  if (!visible) return null;
  return (
    <aside className="analytics-banner" aria-labelledby="public-analytics-heading" data-clarity-mask="true">
      <h2 id="public-analytics-heading"><Bilingual tamil="விருப்பப் பயன்பாட்டுப் பகுப்பாய்வு">Website analytics</Bilingual></h2>
      <p><Bilingual tamil="உங்கள் அனுமதியுடன், முகப்புப் பக்கப் பயன்பாட்டை மைக்ரோசாஃப்ட் கிளாரிட்டி பதிவு செய்யும். பதிவு மற்றும் புகைப்படங்கள் இதில் சேராது.">
        With your permission, Microsoft Clarity records homepage use and sets analytics cookies. Registration and photos are excluded.
      </Bilingual></p>
      <p className="analytics-notice"><a href="https://privacy.microsoft.com/privacystatement" rel="noreferrer">Microsoft Privacy Statement</a> · Change your choice in Privacy settings.</p>
      {choice === "unavailable" && <p role="status"><Bilingual tamil="பகுப்பாய்வு கிடைக்கவில்லை.">Analytics is unavailable in this view.</Bilingual></p>}
      <div className="analytics-actions">
        <button type="button" className="button" onClick={allow}><Bilingual tamil="அனுமதிக்கவும்">Allow analytics</Bilingual></button>
        <button type="button" className="button" onClick={decline}><Bilingual tamil="வேண்டாம்">Decline analytics</Bilingual></button>
      </div>
    </aside>
  );
}
