"use client";

import { useState, type FormEvent } from "react";
import { AdminError, adminRequest } from "../lib/api";
import { displayJudgingPoints, formatJudgingScore, judgingScale, judgingTenths } from "../lib/judging-scale";
import { DataState, useAdminData } from "./live";

type Criterion = { key: string; label: string; weight: number };
type Score = { judgeId: string; version: number; legacy: boolean; marks: Record<string, number | null>; comments: string; total: number; finalizedAt: string | null };
type Judging = { scale?: string; rubric: Criterion[]; mine?: Score | null; summary?: { completed: number; pending: number; average: number | null; status: string };
  judges?: { name: string; score: Score | null }[]; canEditFinalized?: boolean; canRequestCorrection?: boolean };

function ScoreForm({ path, rubric, initial, allowRevision }: { path: string; rubric: Criterion[]; initial: Score | null; allowRevision?: boolean }) {
  const [score, setScore] = useState(initial);
  const [marks, setMarks] = useState<Record<string, string>>(Object.fromEntries(Object.entries(initial?.marks ?? {}).map(([key, value]) => [
    key, value === null || (!initial?.finalizedAt && judgingTenths(String(value)) === undefined) ? "" : String(value),
  ])));
  const [comments, setComments] = useState(initial?.comments ?? "");
  const [editing, setEditing] = useState(false);
  const [reason, setReason] = useState("");
  const [processing, setProcessing] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const entries = rubric.map(({ key, weight }) => ({ key, weight, tenths: judgingTenths(marks[key] ?? "") }));
  const total = entries.reduce((sum, { tenths, weight }) => sum + (tenths ?? 0) * weight, 0) / 1000;
  const previousLegacyMark = (key: string) => {
    const mark = initial?.marks[key];
    return initial?.legacy && !score?.finalizedAt && typeof mark === "number" && judgingTenths(String(mark)) === undefined ? mark : undefined;
  };
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const finalize = submitter?.getAttribute("value") === "finalize";
    if (processing || (score?.finalizedAt && (!editing || !finalize))) return;
    if (editing && reason.trim().length < 10) {
      setError("Enter a reason of at least 10 characters.");
      return;
    }
    if (entries.some(({ tenths }) => tenths === undefined || (tenths === null && (finalize || initial?.legacy)))) {
      setError(finalize ? "Enter all five marks from 0 to 10 in increments of 0.1 before finalizing."
        : "Use increments of 0.1 and re-enter any legacy mark that needs a new value.");
      return;
    }
    setProcessing(true); setMessage(""); setError("");
    try {
      const saved = await adminRequest<Score>(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        scale: judgingScale, marks: Object.fromEntries(entries.map(({ key, tenths }) => [key, tenths])), comments, finalize, version: score?.version ?? 0,
        ...(editing ? { reason } : {}),
      }) });
      setScore(saved); setEditing(false); setReason(""); setMessage(finalize ? "Review finalized." : "Draft saved.");
    } catch (failure) {
      const status = failure instanceof AdminError ? failure.status : 503;
      setError(status === 409 ? "This score changed or was finalized. Reload the entry to see the latest version."
        : status === 422 ? "Check the marks for this review." : "Could not confirm the save. Reload to verify the current review before retrying.");
    } finally { setProcessing(false); }
  }
  return <form className="form-stack" onSubmit={save}>
    <p className="muted small">Traditional black-and-white Kolam designs are eligible for full marks.</p>
    {score?.finalizedAt && allowRevision && !editing && <button type="button" className="button button--secondary"
      onClick={() => { setEditing(true); setError(""); }}>Edit score</button>}
    <fieldset className="form-stack" disabled={processing || Boolean(score?.finalizedAt && !editing)}>
      {rubric.map(({ key, label, weight }) => {
        const previous = previousLegacyMark(key);
        return <label key={key}>{label} (0–10 · {weight}%)
          <input type="number" inputMode="decimal" min={0} max={10} step={0.1} value={marks[key] ?? ""}
            onChange={(event) => setMarks({ ...marks, [key]: event.target.value })} />
          {previous !== undefined && <span className="muted small">Previous mark: {displayJudgingPoints(previous)}/10. Re-enter in tenths to save.</span>}
        </label>;
      })}
      <p><strong>{score?.finalizedAt || !entries.some(({ tenths }) => tenths === null) ? "Weighted score" : "Weighted score so far"} {formatJudgingScore(score?.finalizedAt && !editing ? score.total : total)}</strong></p>
      <label>Remarks <textarea rows={4} maxLength={2000} value={comments} onChange={(event) => setComments(event.target.value)} /></label>
      {editing ? <label>Reason for revising the finalized score
        <textarea required minLength={10} maxLength={1000} value={reason} onChange={(event) => setReason(event.target.value)} /></label>
        : <button className="button button--secondary" value="draft">Save draft</button>}
      <button className="button button--primary" value="finalize">{editing ? "Finalize revised score" : "Finalize score"}</button>
    </fieldset>
    {score?.finalizedAt && <p>Reviewed</p>}
    {message && <p role="status">{message}</p>}{error && <p className="field-error" role="alert">{error}</p>}
  </form>;
}

function PublishedCorrection({ path, judgeId }: { path: string; judgeId: string }) {
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    try {
      await adminRequest(path + "/correction", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ judgeId, reason: new FormData(form).get("reason") }) });
      form.reset();
      setNotice("Correction recorded for review. Published results remain unchanged.");
    } catch { setNotice("Could not record the correction. Refresh before trying again."); }
    finally { setBusy(false); }
  }
  return <form onSubmit={send} className="form-stack">
    <label>Reason for requesting a published-score correction<textarea name="reason" minLength={10} maxLength={1000} required /></label>
    <button className="button button--secondary" disabled={busy}>Record correction request</button>
    {notice && <p role="status">{notice}</p>}
  </form>;
}

export function JudgingScore({ id, judge }: { id: string; judge: boolean }) {
  const path = `/judging/entries/${encodeURIComponent(id)}`;
  const { data, error, refresh } = useAdminData<Judging>(path);
  return <section className="panel inset"><h2>{judge ? "Manual scoring" : "Judge scores"}</h2>
    {!data ? <DataState error={error} retry={refresh} /> : data.scale !== judgingScale ? <p role="status">The updated scoring API is unavailable.</p>
      : judge ? <ScoreForm path={path} rubric={data.rubric} initial={data.mine ?? null} allowRevision={data.canEditFinalized} /> : <>
      <p><strong>{data.summary?.average == null ? "No average yet" : formatJudgingScore(data.summary.average)}</strong> · {data.summary?.status.toLowerCase()} · {data.summary?.completed} completed · {data.summary?.pending} pending</p>
      {data.judges?.map(({ name, score }, index) => <details key={`${name}-${index}`}>
        <summary>{name} · {score ? `${formatJudgingScore(score.total)} · ${score.finalizedAt ? "Reviewed" : "Draft"}` : "Pending"}</summary>
        {score && <><dl className="detail-grid compact">{data.rubric.map(({ key, label, weight }) => <div key={key}><dt>{label} ({weight}%)</dt>
          <dd>{score.marks[key] === null ? "—" : formatJudgingScore(score.marks[key])}</dd></div>)}</dl><p>{score.comments || "No remarks"}</p>
          {data.canRequestCorrection && score.finalizedAt && <PublishedCorrection path={path} judgeId={score.judgeId} />}</>}
      </details>)}
    </>}
  </section>;
}
