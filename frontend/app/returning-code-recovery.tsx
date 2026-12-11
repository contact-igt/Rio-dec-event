"use client";

import { useState } from "react";

const participantIdPattern = /^RIO(?:00[1-9]|0[1-9][0-9]|[1-9][0-9]{2,18}|-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})$/;

export function ReturningCodeRecovery({ mobile }: { mobile?: string }) {
  const [number,setNumber] = useState("");
  const whatsapp = (mobile || number).trim().replace(/[\s()-]/g,"");
  const [publicId, setPublicId] = useState("");
  const [working, setWorking] = useState(false);
  const [notice, setNotice] = useState("");
  async function send() {
    const reference = publicId.trim().toLowerCase().replace(/^rio/,"RIO");
    if (!/^(?:\+91)?[6-9]\d{9}$/.test(whatsapp)) {
      setNotice("Enter the Indian WhatsApp number you registered with.");
      return;
    }
    if (reference && !participantIdPattern.test(reference)) {
      setNotice("Check the Registration ID or leave it blank.");
      return;
    }
    setWorking(true);
    setNotice("");
    try {
      const response = await fetch("/api/private-test/recovery", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ whatsapp, publicId: reference || undefined }) });
      setNotice(response.ok ? "If the details match a registration, the team will review the request and contact you on WhatsApp."
        : "Could not send the request now. Please try again later.");
    } catch {
      setNotice("Could not send the request now. Please try again later.");
    } finally { setWorking(false); }
  }
  return <details><summary>Forgot returning code?</summary>
    {!mobile && <label>Registered WhatsApp number<input type="tel" autoComplete="tel" maxLength={40}
      value={number} onChange={(event) => setNumber(event.target.value)}
      onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} /></label>}
    <label>Registration ID (if known)<input value={publicId} maxLength={40}
      onChange={(event) => setPublicId(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} /></label>
    <button className="button" type="button" disabled={working}
      onClick={() => void send()}>Request recovery</button>
    {notice && <p role="status">{notice}</p>}
  </details>;
}
