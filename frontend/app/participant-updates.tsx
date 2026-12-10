"use client";

import { useRef, useState, type FormEvent } from "react";
import { prizes } from "./content";

type Updates = { registered: boolean; submissions: number; weeks: { week: number; place: number; certificate: boolean }[];
  shortlisted?: { week: number; published: boolean; entries: string[] }[];
  final?: { published: boolean; place: number; certificate: boolean } };

export function ParticipantUpdates() {
  const form = useRef<HTMLFormElement>(null);
  const [updates, setUpdates] = useState<Updates>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (process.env.NEXT_PUBLIC_RIO_HOSTED_DEMO !== "true") return null;

  async function request(week?: number | "FINAL") {
    if (!form.current || busy || !form.current.reportValidity()) return;
    const input = new FormData(form.current);
    setBusy(true);
    setError("");
    if (!week) setUpdates(undefined);
    try {
      const response = await fetch(`/api/private-test/${week ? "certificate" : "updates"}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store",
        body: JSON.stringify({ whatsapp: input.get("whatsapp"), returningCode: String(input.get("returningCode") ?? "").trim(), week }),
      });
      if (response.status === 401) {
        setUpdates(undefined);
        setError("Check your mobile number and private returning code.");
        return;
      }
      if (!response.ok) {
        setError(response.status === 404 && week ? "No certificate is available for this week." : "Could not load your updates. Try again shortly.");
        return;
      }
      if (!week) { setUpdates(await response.json()); return; }
      if (!response.headers.get("content-type")?.startsWith("application/pdf")) throw new Error("Unexpected download");
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      const filename = /^attachment; filename="(RIO-(?:DEMO-)?2026-(?:W[1-3]|FINAL)-P(?:[1-9]|1[0-9]|20)-RIO\d{3,19}\.pdf)"$/i
        .exec(response.headers.get("content-disposition") ?? "")?.[1];
      link.download = filename ?? `RIO-certificate-week-${week}.pdf`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError("Could not complete the request. Try again shortly.");
    } finally {
      setBusy(false);
    }
  }
  function check(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void request();
  }
  return <details className="registration participant-updates">
    <summary>Participant updates and certificates</summary>
    <form ref={form} method="post" action="/api/private-test/updates" className="form-grid" onSubmit={check} onChange={() => { setUpdates(undefined); setError(""); }}>
      <div className="field full"><label htmlFor="updates-mobile">Mobile number</label>
        <input id="updates-mobile" name="whatsapp" type="tel" autoComplete="tel" required maxLength={40} /></div>
      <div className="field full"><label htmlFor="updates-code">Private returning code</label>
        <input id="updates-code" name="returningCode" type="password" autoComplete="off" required maxLength={84} /></div>
      <button type="submit" className="button" disabled={busy}>Check updates</button>
    </form>
    {busy && <p className="form-status" role="status">Checking participant updates…</p>}
    {error && <p className="form-status" role="alert">{error}</p>}
    {updates && <div className="form-status" role="status">
      <p>Registration confirmed. {updates.submissions} completed {updates.submissions === 1 ? "submission" : "submissions"}.</p>
      {updates.shortlisted && <ul>{updates.shortlisted.map(({ week, published, entries }) => <li key={week}>Week {week}: {
        !published ? "Shortlist pending" : entries.length ? `Shortlisted: ${entries.join(", ")}` : "No shortlisted entries"
      }</li>)}</ul>}
      {updates.final && <p>{
        !updates.final.published ? "Final results pending." : updates.final.place ? `Congratulations! You won ${prizes[updates.final.place - 1]?.label}.` : "Final results published."
      } {updates.final.certificate && <button type="button" className="button" disabled={busy} onClick={() => void request("FINAL")}>Download final certificate</button>}</p>}
      {updates.weeks.length ? <ul>{updates.weeks.map(({ week, place, certificate }) => <li key={week}>
        Week {week}: {place ? `Congratulations! You won ${prizes[place - 1]?.label ?? `place ${place}`}.` : "Results published"}
        {certificate && <> Certificate available. <button type="button" className="button" disabled={busy} onClick={() => void request(week)}>Download certificate</button></>}
      </li>)}</ul> : !updates.final && <p>Weekly results and certificates will appear here when available.</p>}
    </div>}
  </details>;
}
