"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ReturningCodeRecovery } from "./returning-code-recovery";
import { prizes } from "./content";
import { RegistrationText } from "./registration-copy";

type Updates = { competitionId?: string; registered: boolean; submissions: number; weeks: { week: number; place: number; certificate: boolean }[];
  entries?: { week: number; submissionId: string; final?: boolean; submittedOn?: string; underReview?: boolean; status: "PENDING" | "SHORTLISTED" | "NOT_SHORTLISTED" }[];
  shortlisted?: { week: number; published: boolean; entries: string[] }[];
  finalRound?: { eligible: boolean; submissionOpen: boolean; canSubmit: boolean; published: boolean; shortlisted: boolean };
  final?: { published: boolean; place: number; certificate: boolean; prizeTitle?: string | null } };

type Credentials = { whatsapp: string; returningCode: string };
const benefits = [
  ["Check your shortlist status", "See whether your Kolam is shortlisted each week.", "M8 5H5v16h14V5h-3M8 3h8v5H8zM8 14l3 3 5-6"],
  ["Check final winner status", "See whether you received a published final prize.", "M8 4h8v6a4 4 0 0 1-8 0Zm0 2H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4m-4 2v5m-4 1h8"],
  ["View your results", "View the published results for your entries.", "M4 20h16M6 17v-5h3v5m2 0V8h3v9m2 0V4h3v13"],
  ["Download your certificate", "Available to published final winners.", "M7 3h10v11H7zM9 14l-2 6 5-2 5 2-2-6M10 7h4m-4 3h4"],
] as const;

function fetchUpdates(credentials: Credentials, week?: number | "FINAL", signal?: AbortSignal, competitionId?: string) {
  return fetch(`/api/private-test/${week ? "certificate" : "updates"}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store",
    body: JSON.stringify({ ...credentials,week,competitionId }), signal,
  });
}

export function ParticipantUpdates({ credentials }: { credentials?: Credentials }) {
  const form = useRef<HTMLFormElement>(null);
  const [updates, setUpdates] = useState<Updates>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [mobileInput, setMobileInput] = useState("");
  const whatsapp = credentials?.whatsapp;
  const returningCode = credentials?.returningCode;
  useEffect(() => {
    if (!whatsapp || !returningCode || process.env.NEXT_PUBLIC_RIO_HOSTED_DEMO !== "true") return;
    const controller = new AbortController();
    void fetchUpdates({ whatsapp, returningCode }, undefined, controller.signal).then(async (response) => {
      if (!response.ok) throw new Error("Updates unavailable");
      const result: Updates = await response.json();
      if (!controller.signal.aborted) { setUpdates(result); setError(""); }
    }).catch(() => {
      if (!controller.signal.aborted) setError("Could not load your updates. Use Check updates to try again.");
    });
    return () => controller.abort();
  }, [whatsapp, returningCode]);
  if (process.env.NEXT_PUBLIC_RIO_HOSTED_DEMO !== "true") return null;

  async function request(week?: number | "FINAL") {
    if (busy || !credentials && (!form.current || !form.current.reportValidity())) return;
    const input = form.current ? new FormData(form.current) : undefined;
    setBusy(true);
    setError("");
    if (!week) setUpdates(undefined);
    try {
      const response = await fetchUpdates(credentials ?? {
        whatsapp: String(input?.get("whatsapp") ?? ""), returningCode: String(input?.get("returningCode") ?? "").trim(),
      }, week,undefined,week === "FINAL" ? updates?.competitionId : undefined);
      if (response.status === 401) {
        setUpdates(undefined);
        setError("Check your mobile number and private returning code.");
        return;
      }
      if (!response.ok) {
        setError(response.status === 404 && week ? "No certificate is available for this result." : "Could not load your updates. Try again shortly.");
        return;
      }
      if (!week) { setUpdates(await response.json()); return; }
      if (!response.headers.get("content-type")?.startsWith("application/pdf")) throw new Error("Unexpected download");
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      const filename = /^attachment; filename="(RIO-(?:DEMO-)?(?:2026|[0-9a-f-]{36})-(?:W[1-3]|FINAL)-P(?:[1-9]|1[0-9]|20)-RIO\d{3,19}\.pdf)"$/i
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
  return <section className="updates-panel" aria-labelledby="updates-heading">
    <h2 id="updates-heading">Participant Updates &amp; Certificates</h2>
    <ul className="updates-benefits" role="list">
      {benefits.map(([label,description,path]) => <li key={label}>
        <svg className="landing-icon" viewBox="0 0 24 24" aria-hidden="true"><path d={path} /></svg>
        <div><strong>{label}</strong><p>{description}</p></div>
      </li>)}
    </ul>
    <details className="participant-updates" open={credentials ? true : undefined}>
      <summary>Access Participant Updates &amp; Certificates</summary>
      <div className="registration updates-lookup">
      {credentials ? <button type="button" className="text-button" disabled={busy} onClick={() => void request()}>Check Updates</button> :
      <form ref={form} method="post" action="/api/private-test/updates" className="form-grid" onSubmit={check} onChange={() => { setUpdates(undefined); setError(""); }}>
        <div className="field full"><label htmlFor="updates-mobile">Mobile number</label>
          <input id="updates-mobile" name="whatsapp" type="tel" autoComplete="tel" required maxLength={40}
            value={mobileInput} onChange={(event) => setMobileInput(event.target.value)} /></div>
        <div className="field full"><label htmlFor="updates-code">Private returning code</label>
          <input id="updates-code" name="returningCode" type="password" autoComplete="new-password" required maxLength={84} />
          <p className="field-hint"><RegistrationText text="Enter your 8-digit code or your existing private returning code." /></p></div>
        <button type="submit" className="button" disabled={busy}>Check Updates</button>
      </form>}
      {!credentials && <ReturningCodeRecovery mobile={mobileInput} />}
      {busy && <p className="form-status" role="status">Checking participant updates…</p>}
      {error && <p className="form-status" role="alert">{error}</p>}
      {updates && <div className="form-status" role="status">
        <p>Registration confirmed. {updates.submissions} completed {updates.submissions === 1 ? "submission" : "submissions"}.</p>
        {updates.entries && <ul>{updates.entries.map(({ week,submissionId,status,underReview,final,submittedOn }) => <li key={submissionId}>
          {final ? "Final round" : `Round ${week}`}{submittedOn ? ` · ${submittedOn} IST` : ""} · {submissionId} · Submission received · {status === "PENDING" ? (underReview ? "Under review · results pending publication" : "Results pending publication") :
            status === "SHORTLISTED" ? "Shortlisted" : "Not shortlisted"}
        </li>)}</ul>}
        {updates.shortlisted && <ul>{updates.shortlisted.map(({ week, published, entries }) => <li key={week}>Week {week}: {
          !published ? "Shortlist pending" : entries.length ? `Shortlisted: ${entries.join(", ")}` : "No shortlisted entries"
        }</li>)}</ul>}
        {updates.finalRound && <div>
          <p><RegistrationText text={updates.finalRound.eligible ? "You qualified for the exclusive final round." : "You have not qualified for the exclusive final round."} /></p>
          {updates.finalRound.eligible && <p><RegistrationText text={updates.finalRound.submissionOpen
            ? updates.finalRound.canSubmit ? "You can submit a new final-round entry." : "Your final-round allowance has been used."
            : "Final-round submissions are currently closed."} /></p>}
          <p>{updates.finalRound.published ? updates.finalRound.shortlisted ? "You are on the published final shortlist."
            : "You are not on the published final shortlist." : "Final shortlist pending publication."}</p>
        </div>}
        {updates.final && <p>{
          !updates.final.published ? "Final results pending." : updates.final.place ? `Congratulations! You won ${updates.final.prizeTitle ??
            prizes[updates.final.place - 1]?.label ?? `Prize ${updates.final.place}`}.` : "Final results published."
        } {updates.final.certificate && <button type="button" className="button" disabled={busy} onClick={() => void request("FINAL")}>Download Final Certificate</button>}</p>}
        {updates.weeks.length ? <ul>{updates.weeks.map(({ week, place, certificate }) => <li key={week}>
          Week {week}: {place ? `Congratulations! You won ${prizes[place - 1]?.label ?? `place ${place}`}.` : "Results published"}
          {certificate && <> Certificate available. <button type="button" className="button" disabled={busy} onClick={() => void request(week)}>Download Certificate</button></>}
        </li>)}</ul> : !updates.final && <p>Weekly results and certificates will appear here when available.</p>}
      </div>}
      </div>
    </details>
  </section>;
}
