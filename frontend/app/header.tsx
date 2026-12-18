"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { competition, images, navigation } from "./content";

export function Header({ publicOnly = false }: { publicOnly?: boolean }) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      toggle.current?.focus();
    }
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [open]);

  return (
    <header className="site-header">
      <div className="shell header-inner">
        <a href={publicOnly ? "#top" : "/#top"} rel="noreferrer" className="header-logo" aria-label={`${competition.organizer}, competition home`}>
          <Image unoptimized src={images.displayLogo} alt={competition.organizer} width={2891} height={1669} />
        </a>
        <nav id="main-navigation" aria-label="Competition" className={open ? "navigation is-open" : "navigation"}>
          {navigation.map(([label, href]) => <a key={href} href={publicOnly && href === "#winners" ? "/registration#winners" : href} rel="noreferrer" onClick={() => setOpen(false)}>{label}</a>)}
        </nav>
        <div className="header-actions">
          <a className="button header-cta registration-cta" href={publicOnly ? "/registration#registration" : "#registration"} rel="noreferrer" onClick={() => setOpen(false)}>Register Now</a>
          <button type="button" className="menu-toggle" ref={toggle} aria-controls="main-navigation" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? "Close" : "Menu"}
          </button>
        </div>
      </div>
    </header>
  );
}
