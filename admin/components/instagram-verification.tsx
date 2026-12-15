"use client";

import { useState, type FormEvent } from "react";
import { adminRequest, dateTime } from "../lib/api";
import { Modal } from "./ui";

export type InstagramStatus = "PENDING" | "VERIFIED" | "NOT_FOLLOWING";
export type InstagramProfile = {
  publicId: string; whatsapp: string | null; email: string | null; instagramUsername: string | null;
  instagramProfileUrl: string | null; instagramStatus: InstagramStatus; instagramReviewedAt: string | null;
  instagramReviewedBy: string | null; instagramNotes: string | null; instagramConfirmedAt: string | null;
};
type Review = { status: InstagramStatus; profileUrl: string | null; reviewedBy: string; reviewedAt: string; notes: string | null };
export const instagramStatusLabels: Record<InstagramStatus,string> = {
  PENDING: "Pending Verification", VERIFIED: "Verified", NOT_FOLLOWING: "Not Following",
};

export function InstagramVerification({profile,competitionId,onSaved,readOnly=false}: {
  profile: InstagramProfile; competitionId: string; onSaved(message: string):void; readOnly?: boolean;
}) {
  const [history,setHistory] = useState<Review[]>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const path = `/workflow/instagram/${encodeURIComponent(profile.publicId)}`;
  const headers = {"X-RIO-Competition":competitionId};
  async function open() {
    setBusy(true);
    setError("");
    try {
      const result = await adminRequest<{history:Review[]}>(path,{headers});
      setHistory(result.history);
    } catch { setError("Could not load the verification history."); }
    finally { setBusy(false); }
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnly || busy) return;
    const data = new FormData(event.currentTarget);
    const url = String(data.get("profileUrl") ?? "").trim();
    const status = data.get("status");
    if (!url && (status === "VERIFIED" || profile.instagramProfileUrl)) {
      setError("Enter a profile link before verifying this participant.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await adminRequest<{replacements:{round:number;removed:string[];added:string[];suggested:string[]}[]}>(path,{
        method:"POST",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify({
          status,notes:data.get("notes"),expectedReviewedAt:profile.instagramReviewedAt,...(url ? {profileUrl:url} : {}),
        }),
      });
      const message = result.replacements.map(({round,removed,added,suggested})=>`Round ${round}. ${removed.length ? "Removed " + removed.join(", ") + ". " : ""}${added.length ? "Added " + added.join(", ") + ". " : ""}${suggested.length ? "Review replacement " + suggested.join(", ") + "." : ""}`).join(" ");
      setHistory(undefined);
      onSaved(message || "Instagram review saved.");
    } catch { setError("Could not save. Check the profile link and self-confirmation, or reload if another Admin reviewed this participant."); }
    finally { setBusy(false); }
  }
  return <div>
    <strong>{instagramStatusLabels[profile.instagramStatus]}</strong>
    <p>{profile.instagramProfileUrl && /^https:\/\/www\.instagram\.com\/[a-z0-9_.]+\/$/.test(profile.instagramProfileUrl)
      ? <a className="text-link" href={profile.instagramProfileUrl} target="_blank" rel="noopener noreferrer">@{profile.instagramUsername}</a> : "No profile link"}</p>
    <p>{profile.whatsapp ?? "—"}<br />{profile.email ?? "—"}</p>
    {profile.instagramReviewedAt && <p>Reviewed {dateTime(profile.instagramReviewedAt)}</p>}
    <button type="button" className="button button--secondary" disabled={busy} onClick={() => void open()}>
      {readOnly ? "Review history" : "Review Instagram"}
    </button>
    {error && !history && <p role="alert">{error}</p>}
    {history && <Modal title={`Instagram verification · ${profile.publicId}`} onClose={() => {if (!busy) setHistory(undefined);}}>
      <p>{profile.instagramConfirmedAt ? "Participant confirmed they follow RIO." : "No participant confirmation recorded."} Review the username in the official followers list before marking Verified.</p>
      {!readOnly && <form className="form-stack" onSubmit={save}>
        <label>Instagram profile link<input name="profileUrl" type="url" maxLength={500} defaultValue={profile.instagramProfileUrl ?? ""} /></label>
        <p>Changing the profile link resets verification to Pending.</p>
        <label>Status<select name="status" defaultValue={profile.instagramStatus}>
          {Object.entries(instagramStatusLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select></label>
        <label>Review notes (optional)<textarea name="notes" maxLength={1000} defaultValue={profile.instagramNotes ?? ""} /></label>
        <button className="button button--primary" disabled={busy}>{busy ? "Saving…" : "Save verification"}</button>
      </form>}
      {error && <p role="alert">{error}</p>}
      <h3>Verification history</h3>
      {history.length ? <ul>{history.map((item,i)=><li key={i}>{instagramStatusLabels[item.status]} · {dateTime(item.reviewedAt)} · {item.reviewedBy}{item.notes ? ` · ${item.notes}` : ""}</li>)}</ul>
      : <p>No manual reviews recorded.</p>}
    </Modal>}
  </div>;
}
