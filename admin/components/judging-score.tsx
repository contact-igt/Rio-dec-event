"use client";

import { useState, type FormEvent } from "react";
import { AdminError, adminRequest } from "../lib/api";
import { displayJudgingPoints, formatJudgingScore, storedJudgingMark } from "../lib/judging-scale";
import { DataState, useAdminData } from "./live";

type Criterion = { key: string; label: string; maximum: number };
type Score = { version: number; marks: Record<string, number>; comments: string; total: number; finalizedAt: string | null };
type Judging = { rubric: Criterion[]; mine?: Score | null; summary?: { completed: number; pending: number; average: number | null; status: string };
  judges?: { name: string; score: Score | null }[] };

function ScoreForm({ path, rubric, initial }: { path: string; rubric: Criterion[]; initial: Score | null }) {
  const [score, setScore] = useState(initial);
  const [marks, setMarks] = useState<Record<string, string>>(Object.fromEntries(Object.entries(initial?.marks ?? {}).map(([key, value]) => [key, displayJudgingPoints(value)])));
  const [comments, setComments] = useState(initial?.comments ?? "");
  const [processing, setProcessing] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const storedMarks = rubric.map(({ key, maximum }) => [key, storedJudgingMark(marks[key] ?? "", maximum)] as const);
  const total = storedMarks.reduce((sum, [, points]) => sum + (points ?? 0), 0);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const finalize = submitter?.getAttribute("value") === "finalize";
    if (processing || score?.finalizedAt) return;
    if (storedMarks.some(([, points]) => points === undefined)) {
      setError("Enter a mark in increments of 0.1 within the range for each criterion.");
      return;
    }
    setProcessing(true); setMessage(""); setError("");
    try {
      const saved = await adminRequest<Score>(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        marks: Object.fromEntries(storedMarks), comments, finalize, version: score?.version ?? 0,
      }) });
      setScore(saved); setMessage(finalize ? "Review finalized." : "Draft saved.");
    } catch (failure) {
      const status = failure instanceof AdminError ? failure.status : 503;
      setError(status === 409 ? "This score changed or was finalized. Reload the entry to see the latest version."
        : status === 422 ? "Enter valid marks for every criterion." : "Could not save this review. Try again.");
    } finally { setProcessing(false); }
  }
  return <form className="form-stack" onSubmit={save}>
    <p className="muted small">Traditional black-and-white Kolam designs are eligible for full marks. Finalized reviews are locked.</p>
    <fieldset className="form-stack" disabled={processing || Boolean(score?.finalizedAt)}>
      {rubric.map(({ key, label, maximum }) => <label key={key}>{label} (0–{displayJudgingPoints(maximum)})
        <input type="number" inputMode="decimal" min={0} max={displayJudgingPoints(maximum)} step={0.1} required value={marks[key] ?? ""}
          onChange={(event) => setMarks({ ...marks, [key]: event.target.value })} />
      </label>)}
      <p><strong>Total {formatJudgingScore(total)}</strong></p>
      <label>Remarks <textarea rows={4} maxLength={2000} value={comments} onChange={(event) => setComments(event.target.value)} /></label>
      <button className="button button--secondary" value="draft">Save draft</button>
      <button className="button button--primary" value="finalize">Finalize score</button>
    </fieldset>
    {score?.finalizedAt && <p>Reviewed</p>}
    {message && <p role="status">{message}</p>}{error && <p className="field-error" role="alert">{error}</p>}
  </form>;
}

export function JudgingScore({ id, judge }: { id: string; judge: boolean }) {
  const path = `/judging/entries/${encodeURIComponent(id)}`;
  const { data, error, refresh } = useAdminData<Judging>(path);
  return <section className="panel inset"><h2>{judge ? "Manual scoring" : "Judge scores"}</h2>
    {!data ? <DataState error={error} retry={refresh} /> : judge ? <ScoreForm path={path} rubric={data.rubric} initial={data.mine ?? null} /> : <>
      <p><strong>{data.summary?.average == null ? "No average yet" : formatJudgingScore(data.summary.average)}</strong> · {data.summary?.status.toLowerCase()} · {data.summary?.completed} completed · {data.summary?.pending} pending</p>
      {data.judges?.map(({ name, score }, index) => <details key={`${name}-${index}`}>
        <summary>{name} · {score ? `${formatJudgingScore(score.total)} · ${score.finalizedAt ? "Reviewed" : "Draft"}` : "Pending"}</summary>
        {score && <><dl className="detail-grid compact">{data.rubric.map(({ key, label, maximum }) => <div key={key}><dt>{label}</dt><dd>{displayJudgingPoints(score.marks[key])}/{displayJudgingPoints(maximum)}</dd></div>)}</dl><p>{score.comments || "No remarks"}</p></>}
      </details>)}
    </>}
  </section>;
}
