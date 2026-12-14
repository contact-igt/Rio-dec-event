"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { instagram, legacyParticipationRule, rules } from "./content";

import { Bilingual } from "./registration-copy";

function openRules(dialog: HTMLDialogElement | null) {
  if (!dialog || dialog.open) return;
  dialog.showModal();
  dialog.querySelector(".rules-dialog-body")?.scrollTo(0, 0);
}

export function TermsAndConditionsLink() {
  return <a href="#rules" aria-haspopup="dialog" onClick={(event) => {
    const dialog = document.querySelector<HTMLDialogElement>("#competition-terms");
    if (!dialog) return;
    event.preventDefault();
    openRules(dialog);
  }}>terms and conditions</a>;
}



export function CompetitionRules({ headingIcon, revised = true }: { headingIcon: React.ReactNode; revised?: boolean }) {
  const publicRules = revised ? rules : rules.map((rule, index) => index === 1 ? legacyParticipationRule : index === rules.length - 1
    ? ["Published shortlisted entries qualify for final judging.", "வெளியிடப்பட்ட பட்டியலில் தேர்வான கோலங்கள் இறுதி மதிப்பீட்டுக்குத் தகுதி பெறும்."] as const
    : rule);
  const previewRules = publicRules.slice(0, 7);
  const dialog = useRef<HTMLDialogElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const previewList = useRef<HTMLUListElement>(null);
  const [visibleCount, setVisibleCount] = useState(5);

  useLayoutEffect(() => {
    const region = preview.current;
    const list = previewList.current;
    if (!region || !list) return;
    const measure = () => {
      const bottom = region.getBoundingClientRect().bottom;
      setVisibleCount(Array.from(list.children).filter((item) => item.getBoundingClientRect().bottom <= bottom).length);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(region);
    observer.observe(list);
    measure();
    return () => observer.disconnect();
  }, []);

  return <section className="competition-panel rules-section" id="rules" aria-labelledby="rules-heading">
    <div className="competition-panel-heading">{headingIcon}
      <div><h2 id="rules-heading">Competition Rules &amp; Guidelines</h2>
        <p className="rules-note"><Bilingual tamil="போட்டி விதிமுறைகளையும் பரிசு பெறும் நிபந்தனைகளையும் படியுங்கள்.">Read the terms and prize collection rules.</Bilingual></p></div>
    </div>
    <div className="rules-preview" ref={preview}>
      <ul className="rules-list" role="list" ref={previewList}>
        {previewRules.map(([rule, tamil], index) => <li key={rule} data-fits={index < visibleCount} data-mobile-extra={index >= 3}><span><Bilingual tamil={tamil}>{rule}</Bilingual></span></li>)}
      </ul>
    </div>
    <button className="button rules-open" type="button" aria-haspopup="dialog" onClick={() => openRules(dialog.current)}>
      View All Rules
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 12h15m-6-6 6 6-6 6" />
      </svg>
    </button>
    <dialog id="competition-terms" className="rules-dialog" ref={dialog} aria-labelledby="rules-dialog-heading">
      <div className="rules-dialog-layout">
        <div className="rules-dialog-header">
          <h2 id="rules-dialog-heading"><Bilingual tamil="விதிமுறைகள் மற்றும் நிபந்தனைகள்">Terms &amp; Conditions</Bilingual></h2>
          <button className="rules-close" type="button" onClick={() => dialog.current?.close()}>
            <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="m6 6 12 12M18 6 6 18" />
            </svg>
            <span className="sr-only">Close</span>
          </button>
        </div>
        <div className="rules-dialog-body" tabIndex={0} role="region" aria-labelledby="rules-dialog-heading">
          <ul className="rules-list" role="list">
            {publicRules.map(([rule, tamil]) => <li key={rule}><span><Bilingual tamil={tamil}>{rule}</Bilingual></span></li>)}
            <li><span><Bilingual tamil="பங்கேற்பாளர்கள் ரியோ பெண்கள் மற்றும் குழந்தைகள் மருத்துவமனையின் அதிகாரப்பூர்வ இன்ஸ்டாகிராம் பக்கத்தைப் பின்தொடர வேண்டும். பரிசு வழங்குவதற்கு முன், அவர்கள் பக்கத்தைப் பின்தொடர்கிறார்களா என்பது சரிபார்க்கப்படலாம். அதிகாரப்பூர்வ பக்கத்தைப் பின்தொடராதது பரிசு பெறும் தகுதியைப் பாதிக்கலாம்.">Participants must follow the <a className="text-button" href={instagram}>official RIO Hospital Instagram page</a>. Instagram follow status may be verified before prize distribution. Failure to follow the official page may affect prize eligibility.</Bilingual></span></li>
          </ul>
        </div>
      </div>
    </dialog>
  </section>;
}
