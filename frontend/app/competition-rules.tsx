"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { instagram, rules } from "./content";

const previewRules = rules.slice(0, 7);

export function CompetitionRules({ headingIcon }: { headingIcon: React.ReactNode }) {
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
        <p className="rules-note">Detailed terms and prize collection instructions will be shared once available.</p></div>
    </div>
    <div className="rules-preview" ref={preview}>
      <ul className="rules-list" role="list" ref={previewList}>
        {previewRules.map((rule, index) => <li key={rule} data-fits={index < visibleCount} data-mobile-extra={index >= 5}>{rule}</li>)}
      </ul>
    </div>
    <button className="button rules-open" type="button" aria-haspopup="dialog" onClick={() => {
      const modal = dialog.current;
      if (!modal || modal.open) return;
      modal.showModal();
      modal.querySelector(".rules-dialog-body")?.scrollTo(0, 0);
    }}>
      View All Rules
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 12h15m-6-6 6 6-6 6" />
      </svg>
    </button>
    <dialog className="rules-dialog" ref={dialog} aria-labelledby="rules-dialog-heading">
      <div className="rules-dialog-layout">
        <div className="rules-dialog-header">
          <h2 id="rules-dialog-heading">Competition Rules &amp; Guidelines</h2>
          <button className="button" type="button" onClick={() => dialog.current?.close()}>Close</button>
        </div>
        <div className="rules-dialog-body" tabIndex={0} role="region" aria-labelledby="rules-dialog-heading">
          <ul className="rules-list" role="list">
            {rules.map((rule) => <li key={rule}>{rule}</li>)}
            <li><span>Participants must follow <a className="text-button" href={instagram}>RIO&apos;s official Instagram page</a>.</span></li>
          </ul>
        </div>
      </div>
    </dialog>
  </section>;
}
