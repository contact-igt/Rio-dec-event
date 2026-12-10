"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";

type CardFocus = { index: number; offset: number; interaction: "hover" | "tap" | "keyboard" };

export function SponsorCards() {
  const strip = useRef<HTMLDivElement>(null);
  const pointer = useRef("");
  const [focused, setFocused] = useState<CardFocus | null>(null);

  function focusCard(card: HTMLButtonElement, index: number, interaction: CardFocus["interaction"]) {
    if (!strip.current) return;
    const viewport = strip.current.getBoundingClientRect();
    const { left, width } = card.getBoundingClientRect();
    const center = left + width / 2;
    const inset = width * .55 + 10;
    const offset = Math.max(viewport.left + inset, Math.min(center, viewport.right - inset)) - center;
    setFocused({ index, offset, interaction });
  }

  useEffect(() => {
    if (!focused) return;
    function clearOnResize() { setFocused(null); }
    function dismissTap(event: PointerEvent) {
      if (!(event.target instanceof Element) || !strip.current?.contains(event.target.closest(".sponsor-slot"))) {
        setFocused(null);
      }
    }
    window.addEventListener("resize", clearOnResize);
    if (focused.interaction === "tap") document.addEventListener("pointerdown", dismissTap, true);
    return () => {
      window.removeEventListener("resize", clearOnResize);
      document.removeEventListener("pointerdown", dismissTap, true);
    };
  }, [focused]);

  function clearCard(index: number, interaction: CardFocus["interaction"]) {
    setFocused((current) => current?.index === index && current.interaction === interaction ? null : current);
  }

  return (
    <div className="sponsor-strip" ref={strip}>
      <div className="sponsor-track" data-focused={focused ? "" : undefined}>
        {[0, 1].map((group) => <div className="sponsor-group" key={group}>
          {Array.from({ length: 8 }, (_, slot) => {
            const index = group * 8 + slot;
            const active = focused?.index === index ? focused : null;
            return <button type="button" className="sponsor-slot" key={slot} tabIndex={group === 0 ? 0 : -1}
              data-focused={active ? "" : undefined}
              style={active ? { "--sponsor-focus-offset": `${active.offset}px` } as CSSProperties : undefined}
              onPointerEnter={(event) => {
                if (event.pointerType === "mouse") focusCard(event.currentTarget, index, "hover");
              }}
              onPointerLeave={() => clearCard(index, "hover")}
              onPointerDown={(event) => { pointer.current = event.pointerType; }}
              onClick={(event) => {
                if (event.detail && ["touch", "pen"].includes(pointer.current)) {
                  focusCard(event.currentTarget, index, "tap");
                }
              }}
              onFocus={(event) => {
                if (event.currentTarget.matches(":focus-visible")) focusCard(event.currentTarget, index, "keyboard");
              }}
              onBlur={() => clearCard(index, "keyboard")}
              onKeyDown={(event) => {
                if (event.key === "Escape") setFocused(null);
              }}>
              <span className="sponsor-card">
                <span className="sponsor-logo" aria-hidden="true">Logo</span>
                <span>Sponsor name</span>
              </span>
            </button>;
          })}
        </div>)}
      </div>
    </div>
  );
}
