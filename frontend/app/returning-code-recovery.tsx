"use client";

import { RegistrationText } from "./registration-copy";
import { useId, useRef, useState } from "react";

export function ReturningCodeRecovery({ mobile = "" }: { mobile?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const lock = useRef(false);
  const id = useId();
  const [number, setNumber] = useState<string>();
  const [working, setWorking] = useState(false);
  const [notice, setNotice] = useState("");
  const [invalid, setInvalid] = useState(false);

  async function send() {
    if (lock.current) return;
    const digits = (input.current?.value ?? "").trim().replace(/[\s()-]/g, "");
    const whatsapp = /^(?:\+91|91)?[6-9]\d{9}$/.test(digits) ? "+91" + digits.slice(-10) : undefined;
    if (!whatsapp) {
      setInvalid(true);
      setNotice("Enter the Indian WhatsApp number you registered with.");
      input.current?.focus();
      return;
    }
    lock.current = true;
    setWorking(true);
    setNotice("");
    try {
      const response = await fetch("/api/private-test/recovery", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ whatsapp }), signal: AbortSignal.timeout(12_000) });
      setNotice(response.ok ? "If the number matches a registration, the team will review your request and contact you on WhatsApp."
        : response.status === 429 ? "Too many requests. Please wait and try again."
        : "Could not send the request now. Please try again later.");
    } catch {
      setNotice("Could not send the request now. Please try again later.");
    } finally {
      lock.current = false;
      setWorking(false);
    }
  }

  return <details className="code-recovery">
    <summary><RegistrationText text="Forgot returning code?" /></summary>
    <div className="code-recovery-fields">
      <div className="field">
        <label htmlFor={id}><RegistrationText text="Registered WhatsApp number" /></label>
        <input ref={input} id={id} type="tel" autoComplete="tel" maxLength={40} value={number ?? mobile}
          aria-invalid={invalid || undefined} aria-describedby={notice ? id + "-notice" : undefined}
          onChange={(event) => { setNumber(event.target.value); setInvalid(false); setNotice(""); }}
          onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void send(); } }} />
      </div>
      <button className="button" type="button" disabled={working} onClick={() => void send()}>
        <RegistrationText text={working ? "Sending…" : "Request Recovery"} />
      </button>
      {notice && <p id={id + "-notice"} className="form-status" role={invalid ? "alert" : "status"}><RegistrationText text={notice} /></p>}
    </div>
  </details>;
}
