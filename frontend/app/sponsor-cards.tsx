"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import Image from "next/image";
import type { Sponsor } from "./public-competition";

type SponsorFocus = {
  sponsor: Sponsor;
  button: HTMLButtonElement;
  mode: "hover" | "focus" | "selected";
  left: number;
  top: number;
  shift: number;
};

export function SponsorCards({ sponsors }: { sponsors: Sponsor[] }) {
  const strip = useRef<HTMLDivElement>(null);
  const originals = useRef<HTMLDivElement>(null);
  const website = useRef<HTMLAnchorElement>(null);
  const popoverId = useId();
  const [trackSize, setTrackSize] = useState({ copies: 1, duration: 0 });
  const [focused, setFocused] = useState<SponsorFocus>();
  const displayedFocus = sponsors.some(({ logo, name, link }) =>
    logo === focused?.sponsor.logo && name === focused?.sponsor.name && link === focused?.sponsor.link) ? focused : undefined;

  useEffect(() => {
    const viewport = strip.current;
    const group = originals.current;
    if (!viewport || !group) return;
    function measure() {
      if (!viewport || !group || !group.offsetWidth) return;
      const copies = Math.max(1, Math.ceil(viewport.clientWidth / group.offsetWidth));
      setTrackSize({ copies, duration: group.offsetWidth * copies / 36 });
      setFocused(undefined);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    observer.observe(group);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    function dismissOutside(event: PointerEvent) {
      if (event.target instanceof Node && !strip.current?.contains(event.target)) setFocused(undefined);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (document.activeElement === website.current) displayedFocus?.button.focus();
      setFocused(undefined);
    }
    if (!displayedFocus) return;
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("keydown", escape);
    };
  }, [displayedFocus]);

  function reveal(button: HTMLButtonElement, sponsor: Sponsor, mode: SponsorFocus["mode"]) {
    if (!strip.current) return;
    const viewport = strip.current.getBoundingClientRect();
    const card = button.getBoundingClientRect();
    const previousShift = displayedFocus?.shift ?? 0;
    const center = card.left - viewport.left + card.width / 2 - previousShift;
    const inset = Math.min(card.width / 2, viewport.width / 2);
    const shift = mode === "focus" || (mode === "selected" && previousShift)
      ? Math.max(inset, Math.min(center, viewport.width - inset)) - center : 0;
    const popoverInset = Math.min(92, viewport.width / 2);
    const left = Math.max(popoverInset, Math.min(center + shift, viewport.width - popoverInset));
    setFocused({ sponsor, button, mode, left, top: card.bottom - viewport.top - 4, shift });
  }

  return (
    <div className="sponsor-strip" ref={strip} onPointerLeave={() => {
      setFocused((current) => current?.mode === "hover" ? undefined : current);
    }} onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setFocused((current) => current?.mode === "hover" ? current : undefined);
    }}>
      <div className="sponsor-viewport">
        <div className="sponsor-track" data-animated={trackSize.duration > 0 || undefined} data-paused={Boolean(displayedFocus) || undefined}
          style={{ "--sponsor-duration": `${trackSize.duration}s`, translate: `${displayedFocus?.shift ?? 0}px` } as CSSProperties}>
          {[0, 1].map((half) => <div className="sponsor-half" key={half} aria-hidden={half === 1 || undefined}>
            {Array.from({ length: trackSize.copies }, (_, copy) => {
              const original = half === 0 && copy === 0;
              return <div className="sponsor-group" key={copy} ref={original ? originals : undefined}
                data-clone={!original || undefined} aria-hidden={!original || undefined}>
                {sponsors.map((sponsor, index) => <button key={index} type="button" className="sponsor-logo"
                  tabIndex={original ? 0 : -1} aria-label={sponsor.name}
                  aria-controls={displayedFocus ? popoverId : undefined}
                  onPointerEnter={(event) => {
                    if (event.pointerType === "mouse" && displayedFocus?.mode !== "selected") reveal(event.currentTarget, sponsor, "hover");
                  }}
                  onPointerDown={(event) => { if (event.pointerType === "mouse" || !original) event.preventDefault(); }}
                  onFocus={(event) => { if (event.currentTarget.matches(":focus-visible")) reveal(event.currentTarget, sponsor, "focus"); }}
                  onClick={(event) => {
                    if (displayedFocus?.button === event.currentTarget && displayedFocus.mode === "selected") {
                      setFocused(undefined);
                    } else {
                      reveal(event.currentTarget, sponsor, "selected");
                      if (event.detail === 0 && sponsor.link) requestAnimationFrame(() => website.current?.focus());
                    }
                  }}>
                  <Image src={sponsor.logo} width={160} height={70} alt="" unoptimized referrerPolicy="no-referrer" />
                </button>)}
              </div>;
            })}
          </div>)}
        </div>
      </div>
      {displayedFocus && <div id={popoverId} className="sponsor-popover" style={{ left: displayedFocus.left, top: displayedFocus.top }}>
        <strong>{displayedFocus.sponsor.name}</strong>
        {displayedFocus.sponsor.link && <a ref={website} href={displayedFocus.sponsor.link} target="_blank" rel="noopener noreferrer">Visit Website</a>}
      </div>}
    </div>
  );
}
