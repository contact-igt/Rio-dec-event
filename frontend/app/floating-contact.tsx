"use client";

import { useEffect, useRef, useState } from "react";
import { hospitalContact, socials } from "./content";

const phoneIcon = <path d="M7 3H4a1 1 0 0 0-1 1 17 17 0 0 0 17 17 1 1 0 0 0 1-1v-3l-5-2-2 2a13 13 0 0 1-7-7l2-2z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />;
const platformIcons = {
  Instagram: <g fill="none" stroke="currentColor" strokeWidth="1.7">
    <rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.3" cy="6.8" r="1" fill="currentColor" stroke="none" />
  </g>,
  YouTube: <><rect x="2" y="5" width="20" height="14" rx="4" fill="currentColor" /><path d="m10 8.5 6 3.5-6 3.5Z" fill="var(--contact-color)" /></>,
};

const links = [
  ...socials.map(([platform, href]) => ({ platform, label: `RIO on ${platform}`, href, icon: platformIcons[platform], external: true })),
  { platform: "Phone", label: "Call the RIO hospital emergency line", href: hospitalContact.emergencyPhone, icon: phoneIcon, external: false },
  { platform: "WhatsApp", label: "Message RIO on WhatsApp", href: hospitalContact.whatsapp, external: true,
    icon: <><path d="M3.5 20.5 5 16.8a8.8 8.8 0 1 1 3 3l-4.5.7Z" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="m9 7 1.6 2.7-.8 1a7 7 0 0 0 3.6 3l1-1 2.7 1.4c-.1 1.3-.9 2-2.2 2-2.8-.4-5.9-2.9-7-5.7C7.3 9 7.5 8 9 7Z" fill="currentColor" /></> },
];

export function FloatingContact() {
  const [open, setOpen] = useState(false);
  const [registrationVisible, setRegistrationVisible] = useState(false);
  const rail = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const registration = document.querySelector(".closing-band");
    if (!registration) return;
    const observer = new IntersectionObserver(([entry]) => {
      setRegistrationVisible(entry.isIntersecting);
      if (entry.isIntersecting) setOpen(false);
    });
    observer.observe(registration);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!open) return;
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !rail.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [open]);

  return <nav ref={rail} className="floating-contact" aria-label="Hospital social and contact links"
    data-open={open} data-registration-visible={registrationVisible}
    onKeyDown={(event) => {
      if (event.key === "Escape" && open) {
        setOpen(false);
        toggle.current?.focus();
      }
    }}>
    <button ref={toggle} type="button" className="floating-contact-toggle" aria-label={open ? "Close contact links" : "Show contact links"}
      aria-expanded={open} aria-controls="floating-contact-links" onClick={() => setOpen(!open)}>
      <svg viewBox="0 0 24 24" aria-hidden="true">{open
        ? <path d="m6 6 12 12M6 18 18 6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        : phoneIcon}</svg>
    </button>
    <ul id="floating-contact-links" className="floating-contact-links" role="list">
      {links.map(({ platform, label, href, icon, external }) => <li key={platform}>
        <a className="floating-contact-link" data-platform={platform} href={href} aria-label={label} data-tooltip={label}
          target={external ? "_blank" : undefined} rel={external ? "noopener noreferrer" : undefined}>
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">{icon}</svg>
        </a>
      </li>)}
    </ul>
  </nav>;
}
