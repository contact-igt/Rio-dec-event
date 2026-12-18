"use client";

import { useEffect, useState } from "react";
import { Bilingual } from "./registration-copy";

const officialOrigin = "https://event.riochildrenshospital.com";
const publicAnchors = new Set(["", "#top", "#main-content", "#about", "#participate", "#rules", "#analytics-privacy"]);
const tagUrl = "https://www.clarity.ms/tag/zv0nmwgzi8";
const tagId = "rio-clarity-tag";
type Consent = { ad_Storage: "denied"; analytics_Storage: "granted" | "denied" };
type Clarity = ((command: "consentv2", consent: Consent) => void) & { q?: unknown[][] };

export function ClarityConsent() {
  const [choice, setChoice] = useState<"off" | "allowed" | "declined" | "unavailable">("off");

  useEffect(() => {
    function followLegacyLink() {
      const section = window.location.hash;
      if (section === "#registration" || section === "#winners") window.location.replace("/registration" + section);
    }
    followLegacyLink();
    window.addEventListener("hashchange", followLegacyLink);
    return () => window.removeEventListener("hashchange", followLegacyLink);
  }, []);

  function allow() {
    // Keep URLs and referrers with arbitrary data out of the recorder.
    const { origin, pathname, search, hash } = window.location;
    // Accept ordinary cross-site referrals only when the browser reduced them to an origin.
    const referrer = document.referrer && new URL(document.referrer);
    const safeReferrer = !referrer || referrer.protocol === "https:" && referrer.origin !== officialOrigin && referrer.href === referrer.origin + "/";
    if (window.top !== window.self || origin !== officialOrigin || pathname !== "/" || search ||
        !publicAnchors.has(hash) || !safeReferrer) {
      setChoice("unavailable");
      return;
    }
    if (document.getElementById(tagId)) return;

    const browser = window as Window & { clarity?: Clarity };
    if (browser.clarity) {
      setChoice("unavailable");
      return;
    }
    const queue: Clarity = (...args) => { (queue.q ??= []).push(args); };
    browser.clarity = queue;
    queue("consentv2", { ad_Storage: "denied", analytics_Storage: "granted" });

    const script = document.createElement("script");
    script.id = tagId;
    script.src = tagUrl;
    script.async = true;
    script.referrerPolicy = "no-referrer";
    script.onerror = () => setChoice("unavailable");
    document.head.appendChild(script);
    setChoice("allowed");
  }

  function stop() {
    const browser = window as Window & { clarity?: Clarity };
    try {
      browser.clarity?.("consentv2", { ad_Storage: "denied", analytics_Storage: "denied" });
    } finally {
      // Consent denial can leave limited tracking active. Replace the document to stop it entirely.
      window.location.reload();
    }
  }

  return (
    <section className="band" id="analytics-privacy" aria-labelledby="public-analytics-heading" data-clarity-mask="true">
      <div className="shell prose">
        <h2 id="public-analytics-heading"><Bilingual tamil="விருப்பப் பயன்பாட்டுப் பகுப்பாய்வு">Optional usage analytics</Bilingual></h2>
        <p><Bilingual tamil="உங்கள் அனுமதியுடன், முகப்புப் பக்கத்தில் உங்கள் கிளிக்குகள், உருட்டல் மற்றும் வழிசெலுத்தலை மைக்ரோசாஃப்ட் கிளாரிட்டி பதிவு செய்யலாம். இது போட்டியில் பங்கேற்பதற்கு அவசியமில்லை.">
          With your permission, Microsoft Clarity uses analytics cookies and records clicks, scrolling and navigation on the public homepage to help RIO understand how visitors use it.
        </Bilingual></p>
        <p><Bilingual tamil="பதிவு, புகைப்படப் பதிவேற்றம் மற்றும் முடிவுப் பக்கத்தில் இந்தப் பகுப்பாய்வு இயங்காது. உங்கள் தேர்வு போட்டியில் பங்கேற்பதைப் பாதிக்காது. எப்போது வேண்டுமானாலும் இங்கே பகுப்பாய்வை நிறுத்தலாம்.">
          Registration, uploads and results are excluded. You can stop analytics here at any time. Your choice does not affect participation.
        </Bilingual></p>
        <p><a href="https://privacy.microsoft.com/privacystatement" rel="noreferrer">Microsoft Privacy Statement</a></p>
        {choice === "off" && <>
          <button type="button" className="button button--secondary" onClick={allow}><Bilingual tamil="அனுமதிக்கவும்">Allow analytics</Bilingual></button>{" "}
          <button type="button" className="button button--secondary" onClick={() => setChoice("declined")}><Bilingual tamil="வேண்டாம்">Decline analytics</Bilingual></button>
        </>}
        {choice === "allowed" && <button type="button" className="button button--secondary" onClick={stop}><Bilingual tamil="பகுப்பாய்வை நிறுத்தவும்">Stop analytics</Bilingual></button>}
        {choice === "declined" && <p role="status"><Bilingual tamil="பகுப்பாய்வு முடக்கப்பட்டுள்ளது.">Analytics is off.</Bilingual></p>}
        {choice === "unavailable" && <p role="status"><Bilingual tamil="பகுப்பாய்வு கிடைக்கவில்லை.">Analytics is unavailable in this view.</Bilingual></p>}
      </div>
    </section>
  );
}
