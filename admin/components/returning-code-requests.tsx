"use client";

import { useState, type FormEvent } from "react";
import { Bell } from "lucide-react";
import { DataState, useAdminData } from "./live";
import { AdminError, adminRequest, dateTime } from "../lib/api";

type Match = { publicId:string; name:string; competitionName:string };
type Recovery = { id: string; publicId: string; name?: string; whatsapp?: string; competitionName?: string | null; matches?: Match[]; requestedAt: string; resolvedAt: string | null; resolvedBy: string | null };

export function ReturningCodeRequests() {
  const requests = useAdminData<{ rows: Recovery[]; pending?: number; overallPending?: number }>("/recovery");
  const [selected, setSelected] = useState<Recovery>();
  const [issued, setIssued] = useState<{ code: string; whatsapp: string }>();
  const [notice, setNotice] = useState("");
  const [working, setWorking] = useState(false);
  const [expanded, setExpanded] = useState(false);
  async function resolve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || working) return;
    const form = event.currentTarget;
    const input = new FormData(form);
    setWorking(true); setNotice("");
    try {
      setIssued(await adminRequest("/recovery/" + selected.id, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: input.get("password"), verification: input.get("verification"), targetPublicId:input.get("targetPublicId") ?? undefined }) }));
      setSelected(undefined);
      requests.refresh();
    } catch (error) {
      setNotice(error instanceof AdminError && error.status === 401 ? "The administrator password was not accepted."
        : error instanceof AdminError && error.code === "IDENTITY_SELECTION_REQUIRED"
          ? "Confirm the matching registration and competition before generating a code."
          : "Could not confirm replacement. Refresh the request list before retrying.");
    } finally { form.reset(); setWorking(false); }
  }
  if (requests.error === 404) return null;
  const pending = requests.data?.rows.filter((entry) => !entry.resolvedAt) ?? [];
  const resolved = requests.data?.rows.filter((entry) => entry.resolvedAt) ?? [];
  const count = requests.data?.pending ?? pending.length;
  return <section className={`panel inset page-section${count ? " recovery-pending" : ""}`} aria-labelledby="participant-code-requests">
    <div className="section-header recovery-header">
      <div><h2 id="participant-code-requests"><Bell size={17} aria-hidden /> Participant Code Requests</h2>
        {requests.data && <p role="status">{count ? `${count} pending` : "No pending requests"}{requests.data.overallPending !== undefined && requests.data.overallPending > count && ` · ${requests.data.overallPending} across all competitions`}</p>}</div>
      {requests.data && Boolean(count || resolved.length) && <button type="button" className="button button--secondary"
        aria-expanded={expanded} onClick={() => { setExpanded(!expanded); setSelected(undefined); }}>
        {expanded ? "Hide requests" : "Review requests"}</button>}
    </div>
    {issued && <div className="form-stack">
      <p>Deliver manually to the registered WhatsApp number {issued.whatsapp}. The code cannot be retrieved later.</p>
      <input aria-label="Replacement code" value={issued.code} readOnly autoComplete="off" />
      <button className="button button--primary" type="button" onClick={async () => {
        try { await navigator.clipboard.writeText(issued.code); setIssued(undefined); setNotice("Code copied. Send it privately."); }
        catch { setNotice("Select the code and copy it manually, then dismiss it."); }
      }}>Copy and hide code</button>
      <button className="button button--secondary" type="button" onClick={() => setIssued(undefined)}>Dismiss code</button>
    </div>}
    {selected && <form className="form-stack" onSubmit={resolve}>
      <h3>{selected.matches?.length ? "Verify the matching registration" : `Verify ${selected.publicId}`}</h3>
      {selected.matches?.length ? <label>Verified registration
        <select name="targetPublicId" required defaultValue="">
          <option value="" disabled>Select the registration you verified</option>
          {selected.matches.map((match) => <option key={match.publicId} value={match.publicId}>
            {match.competitionName} · {match.publicId} · {match.name}
          </option>)}
        </select>
      </label> : null}
      <label>How did you verify the participant’s identity? Do not include private details.
        <textarea name="verification" required minLength={10} maxLength={500} />
      </label>
      <label>Confirm your administrator password<input required type="password" name="password" autoComplete="current-password" /></label>
      <button className="button button--primary" disabled={working}>Generate replacement code</button>
    </form>}
    {notice && <p role="status">{notice}</p>}
    {!requests.data ? <DataState error={requests.error} retry={requests.refresh} /> : expanded && <>
      <ul className="detail-list">{pending.map((entry) => <li key={entry.id}>
        <strong>{entry.matches?.length ? "Multiple matching competitions · verify registration" : [entry.publicId,entry.name].filter(Boolean).join(" · ")}</strong>
        <p>{[entry.whatsapp, entry.competitionName, dateTime(entry.requestedAt) + " IST", "Pending"].filter(Boolean).join(" · ")}</p>
          <button className="button button--secondary" type="button" disabled={working || Boolean(issued)}
            onClick={() => { setSelected(entry); setNotice(""); }}>Review request</button>
      </li>)}</ul>
      {resolved.length > 0 && <details><summary>Resolved requests</summary><ul className="detail-list">{resolved.map((entry) =>
        <li key={entry.id}>{entry.publicId} · {dateTime(entry.resolvedAt!)} IST · Resolved by {entry.resolvedBy}</li>)}</ul></details>}
    </>}
  </section>;
}
