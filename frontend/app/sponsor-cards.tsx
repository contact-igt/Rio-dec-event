"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import Image from "next/image";
type SponsorCard = { name: string; logos: readonly string[]; link?: string | null };

export function SponsorCards({ sponsors, alwaysScroll }: { sponsors: SponsorCard[]; alwaysScroll: boolean }) {
  const strip = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const website = useRef<HTMLAnchorElement>(null);
  const distance = useRef(0);
  const revealIndex = useRef<number>(null);
  const popover = useId();
  const [visible, setVisible] = useState(1);
  const [hovered, setHovered] = useState(false);
  const [focus, setFocus] = useState<{ index: number; left: number; top: number; pinned: boolean; button: HTMLButtonElement }>();
  const focused = focus;
  const count = Math.min(sponsors.length, visible);
  const repeat = alwaysScroll && count === sponsors.length && sponsors.length > 1;
  const scrolling = repeat || count < sponsors.length;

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
    const element = track.current;
    if (!element) return;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const cards = Array.from(element.children) as HTMLElement[];
    let frame = 0;
    let lastTime: number | undefined;
    function reset() {
      cancelAnimationFrame(frame);
      lastTime = undefined;
      if (!scrolling || preference.matches) {
        distance.current = 0;
        for (const card of cards) card.style.transform = "";
      } else {
        frame = requestAnimationFrame(move);
      }
    }
    function move(time: number) {
      const stride = cards[1].offsetLeft - cards[0].offsetLeft;
      if (stride > 0) {
        if (revealIndex.current !== null) {
          distance.current = revealIndex.current * stride;
          revealIndex.current = null;
        }
        const loop = stride * sponsors.length;
        if (!focused && !hovered && lastTime !== undefined && !document.hidden) {
          distance.current = (distance.current + Math.min(50, time - lastTime) * .034) % loop;
        }
        cards.forEach((card, index) => {
          const left = (index % sponsors.length) * stride;
          const position = ((left - distance.current + stride) % loop + loop) % loop - stride;
          card.style.transform = `translateX(${position - left}px)`;
        });
      }
      lastTime = time;
      if (!focused && !hovered) frame = requestAnimationFrame(move);
    }
    reset();
    preference.addEventListener("change", reset);
    return () => {
      cancelAnimationFrame(frame);
      preference.removeEventListener("change", reset);
    };
  }, [focused, hovered, repeat, scrolling, sponsors.length]);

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
    const viewport = strip.current.querySelector(".sponsor-viewport")?.getBoundingClientRect();
    const position = button.getBoundingClientRect();
    const outside = viewport && (position.left < viewport.left || position.right > viewport.right);
    if (outside && button.matches(":focus-visible") && scrolling) revealIndex.current = index;
    const box = strip.current.getBoundingClientRect();
    const card = button.getBoundingClientRect();
    const inset = Math.min(104,box.width / 2);
    setFocus({ index,button,pinned,left:Math.max(inset,Math.min(revealIndex.current === index && viewport ? viewport.left-box.left+card.width/2 : card.left-box.left+card.width/2,box.width-inset)),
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
        {sponsors.map((sponsor, index) => (
          <button key={sponsor.logos[0]} type="button" className="sponsor-logo" aria-label={sponsor.name}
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
            <span className="sponsor-artwork" data-count={sponsor.logos.length}>
              {sponsor.logos.map((logo) => <Image key={logo} src={logo} width={240} height={112} alt="" unoptimized referrerPolicy="no-referrer" />)}
            </span>
          </button>
        ))}
        {repeat && sponsors.map(({ logos }) => <div key={logos[0]} aria-hidden="true" className="sponsor-logo sponsor-clone">
          <span className="sponsor-artwork" data-count={logos.length}>
            {logos.map((logo) => <Image key={logo} src={logo} width={240} height={112} alt="" unoptimized referrerPolicy="no-referrer" />)}
          </span>
        </div>)}
      </div>
    </div>
    {focused && <div id={popover} className="sponsor-popover" style={{ left:focused.left,top:focused.top }}>
      <strong>{sponsors[focused.index].name}</strong>
      {sponsors[focused.index].link && <a ref={website} href={sponsors[focused.index].link ?? undefined} target="_blank" rel="noopener noreferrer">Visit Website</a>}
    </div>}
  </div>;
}
