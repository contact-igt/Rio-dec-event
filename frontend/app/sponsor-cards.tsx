"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import Image from "next/image";
import type { Sponsor } from "./public-competition";

export function SponsorCards({ sponsors }: { sponsors: Sponsor[] }) {
  const strip = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const website = useRef<HTMLAnchorElement>(null);
  const previous = useRef<Map<Element, number>>(new Map());
  const popover = useId();
  const [rotation, setRotation] = useState(0);
  const [visible, setVisible] = useState(1);
  const [hovered, setHovered] = useState(false);
  const [focus, setFocus] = useState<{ index: number; left: number; top: number; pinned: boolean; button: HTMLButtonElement }>();
  const first = rotation % sponsors.length;
  const focused = focus;
  const count = Math.min(sponsors.length,visible);

  useEffect(() => {
    const element = strip.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width;
      setVisible(Math.max(1, Math.floor((width + 12) / (width < 600 ? 150 : 240))));
      setFocus(undefined);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (focused || hovered || sponsors.length < 2) return;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const timer = window.setInterval(() => {
      if (preference.matches || document.hidden || !track.current) return;
      previous.current = new Map(Array.from(track.current.children, child => [child,child.getBoundingClientRect().left]));
      setRotation((value) => value + 1);
    }, 3200);
    return () => window.clearInterval(timer);
  }, [focused, hovered, sponsors.length]);

  useLayoutEffect(() => {
    if (!track.current || !previous.current.size) return;
    const children = Array.from(track.current.children);
    children.forEach((child,index) => {
      const before = previous.current.get(child);
      if (before === undefined) return;
      const delta = before - child.getBoundingClientRect().left;
      // The wrapped logo has a single DOM element. Fade it in only when its new slot is visible.
      if (index === children.length-1) {
        if (index < count) child.animate([{ opacity: 0 },{ opacity: 1 }],{ duration: 280,delay: 220,fill: "backwards" });
      } else if (delta) child.animate([{ transform: `translateX(${delta}px)` },{ transform: "translateX(0)" }],{ duration: 430,easing: "ease-in-out" });
    });
    previous.current.clear();
  }, [rotation,count]);

  useEffect(() => {
    if (!focused) return;
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !strip.current?.contains(event.target)) setFocus(undefined);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (document.activeElement === website.current) focused?.button.focus();
      setFocus(undefined);
    }
    document.addEventListener("pointerdown",dismiss);
    document.addEventListener("keydown",escape);
    return () => {
      document.removeEventListener("pointerdown",dismiss);
      document.removeEventListener("keydown",escape);
    };
  }, [focused]);

  function reveal(button: HTMLButtonElement, index: number, pinned: boolean) {
    if (!strip.current) return;
    const box = strip.current.getBoundingClientRect();
    const card = button.getBoundingClientRect();
    const inset = Math.min(104,box.width / 2);
    setFocus({ index,button,pinned,left:Math.max(inset,Math.min(card.left-box.left+card.width/2,box.width-inset)),
      top:card.bottom-box.top-3 });
  }

  return <div className="sponsor-strip" ref={strip} onPointerEnter={(event) => {
    if (event.pointerType === "mouse") setHovered(true);
  }} onPointerLeave={() => {
    setHovered(false);
    setFocus((current) => current?.pinned || current?.button.matches(":focus-visible") ? current : undefined);
  }} onBlur={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setFocus((current) => current?.pinned ? current : undefined);
  }}>
    <div className="sponsor-viewport" data-single={count===1 && sponsors.length===1 || undefined}>
      <div ref={track} className="sponsor-track" style={{ "--sponsor-visible": count } as CSSProperties}>
        {Array.from({ length: sponsors.length }, (_, offset) => {
          const index = (first+offset)%sponsors.length;
          const sponsor = sponsors[index];
          return <button key={index} type="button" className="sponsor-logo" aria-label={sponsor.name}
            aria-expanded={focused?.index===index} aria-controls={focused?.index===index ? popover : undefined}
            onPointerEnter={(event) => {
              if (event.pointerType === "mouse" && !focused?.pinned) reveal(event.currentTarget,index,false);
            }}
            onFocus={(event) => { if (event.currentTarget.matches(":focus-visible")) reveal(event.currentTarget,index,false); }}
            onClick={(event) => {
              if (focused?.index===index && focused.pinned) setFocus(undefined);
              else {
                reveal(event.currentTarget,index,true);
                if (event.detail===0 && sponsor.link) requestAnimationFrame(() => website.current?.focus());
              }
            }}>
            <Image src={sponsor.logo} width={240} height={112} alt="" unoptimized referrerPolicy="no-referrer" />
          </button>;
        })}
      </div>
    </div>
    {focused && <div id={popover} className="sponsor-popover" style={{ left:focused.left,top:focused.top }}>
      <strong>{sponsors[focused.index].name}</strong>
      {sponsors[focused.index].link && <a ref={website} href={sponsors[focused.index].link ?? undefined} target="_blank" rel="noopener noreferrer">Visit Website</a>}
    </div>}
  </div>;
}
