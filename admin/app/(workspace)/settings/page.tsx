"use client";

import { useState, type FormEvent } from "react";
import { DataState, useAdminData } from "../../../components/live";
import { PageHeading } from "../../../components/ui";
import { competition } from "../../../lib/data";
import { AdminError, adminRequest } from "../../../lib/api";

type Recovery = { id: string; publicId: string; requestedAt: string; resolvedAt: string | null; resolvedBy: string | null };

function ReturningCodeRequests() {
  const requests = useAdminData<{ rows: Recovery[] }>("/recovery");
  const [selected, setSelected] = useState<Recovery>();
  const [issued, setIssued] = useState<{ code: string; whatsapp: string }>();
  const [notice, setNotice] = useState("");
  const [working, setWorking] = useState(false);
  async function resolve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || working) return;
    const form = event.currentTarget;
    const input = new FormData(form);
    setWorking(true); setNotice("");
    try {
      setIssued(await adminRequest("/recovery/" + selected.id, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: input.get("password"), verification: input.get("verification") }) }));
      setSelected(undefined);
      requests.refresh();
    } catch (error) {
      setNotice(error instanceof AdminError && error.status === 401 ? "The administrator password was not accepted."
        : "Could not confirm replacement. Refresh the request list before retrying.");
    } finally { form.reset(); setWorking(false); }
  }
  if (requests.error === 404) return null;
  return <section className="panel inset page-section">
    <h2>Returning code recovery</h2>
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
      <h3>Verify {selected.publicId}</h3>
      <label>How did you verify the participant’s identity? Do not include private details.
        <textarea name="verification" required minLength={10} maxLength={500} />
      </label>
      <label>Confirm your administrator password<input required type="password" name="password" autoComplete="current-password" /></label>
      <button className="button button--primary" disabled={working}>Generate replacement code</button>
    </form>}
    {notice && <p role="status">{notice}</p>}
    {!requests.data ? <DataState error={requests.error} retry={requests.refresh} /> : requests.data.rows.length ?
      <ul>{requests.data.rows.map((entry) => <li key={entry.id}>
        {entry.publicId} · {new Date(entry.requestedAt).toLocaleString()} · {entry.resolvedAt ? `Resolved by ${entry.resolvedBy}` :
          <button className="button button--secondary" type="button" disabled={working || Boolean(issued)}
            onClick={() => { setSelected(entry); setNotice(""); }}>Review request</button>}
      </li>)}</ul> : <p>No recovery requests.</p>}
  </section>;
}

export default function Settings() {
  const profile = useAdminData<{ email: string; role: "ADMIN" }>("/auth/me");
  return <>
    <PageHeading title="Settings">View the signed-in account and competition information.</PageHeading>
    <div className="settings-grid">
      {!profile.data ? <DataState error={profile.error} retry={profile.refresh} /> : <section className="panel inset"><h2>Admin profile</h2>
        <dl className="detail-grid compact"><div><dt>Email</dt><dd>{profile.data.email}</dd></div><div><dt>Role</dt><dd>Admin</dd></div></dl>
      </section>}
      <section className="panel inset"><h2>Competition information</h2>
        <dl className="detail-grid compact"><div><dt>Competition</dt><dd>{competition}</dd></div>
          <div><dt>Organiser</dt><dd>RIO Children’s Hospital</dd></div></dl>
      </section>
    </div>
    {profile.data?.role === "ADMIN" && <ReturningCodeRequests />}
  </>;
}
