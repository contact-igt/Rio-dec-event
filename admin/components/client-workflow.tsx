"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { adminRequest, dateTime, type Round } from "../lib/api";
import { DataState, useAdminData } from "./live";
import { PageHeading } from "./ui";
import { ScoreForm, type Criterion, type Score } from "./judging-score";
import { formatJudgingScore } from "../lib/judging-scale";

type PublishedEntry = { participantId: string; submissionId: string };
type Workflow = {
  event?: { startsAt: string; endsAt: string; finalOpensAt: string; finalClosesAt: string; resultsAt: string; prizes: string[]; sponsors: unknown[] };
  weeks: { week: number; opensAt: string; closesAt: string; publishAfter: string; limit: number; total: number; pending: number;
    shortlisted: number; publishedAt: string | null }[];
  finalPool: PublishedEntry[];
  pendingFinal: number;
  ranking: { participantId: string; entryIds: string[]; rank: number; average: number }[];
  publication?: { version: number; state: string; winners: PublishedEntry[]; resolution: string };
  published?: PublishedEntry[];
};

function useWorkflowAction(refresh: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function act(path: string, data: unknown = {}) {
    if (busy) return;
    setBusy(true); setError("");
    try {
      await adminRequest(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      refresh();
    } catch { setError("Could not save. Check the schedule, permissions and latest review status, then try again."); }
    finally { setBusy(false); }
  }
  return { act, busy, error, setError };
}

export function ClientEntryReview({ id, judge, final }: { id: string; judge: boolean; final: boolean }) {
  const path = `/workflow/entry/${encodeURIComponent(id)}`;
  const { data, error, refresh } = useAdminData<{
    status: string; shortlisted: number; limit?: number; eligible: boolean; canShortlist: boolean; canScore: boolean;
    score?: Score; scores: Score[]; rubric: Criterion[]; history: { version: number; total: number; reason: string | null; recordedAt: string }[];
  }>(path);
  const action = useWorkflowAction(refresh);
  return <section className="panel inset">
    <h2>{final ? "Final judging" : "Weekly shortlisting"}</h2>
    {!data ? <DataState error={error} retry={refresh} /> : <>
      <p role="status">{data.status}{data.limit ? ` · ${data.shortlisted} of ${data.limit} shortlisted` : ""}</p>
      {!final && data.canShortlist && <div className="form-actions">
        {data.status !== "Shortlisted" && <button className="button button--primary" disabled={action.busy}
          onClick={() => void action.act(path, { action: "shortlist" })}>Shortlist</button>}
        {data.status !== "Not Shortlisted" && <button className="button button--secondary" disabled={action.busy}
          onClick={() => void action.act(path, { action: "remove" })}>{data.status === "Shortlisted" ? "Remove from shortlist" : "Mark not shortlisted"}</button>}
      </div>}
      {final && (judge && data.canScore ? <ScoreForm path={path} rubric={data.rubric} initial={data.score ?? null} allowRevision final />
        : !data.eligible ? <p>This entry is outside the published final judging pool.</p>
          : judge ? <p>{data.score ? `Final score: ${formatJudgingScore(data.score.total)}` : "Final judging is not open."}</p>
            : <p>{data.scores.length ? data.scores.map((score) => formatJudgingScore(score.total)).join(", ") : "Final score pending."}</p>)}
      {!judge && !final && data.eligible && <Link className="text-link" href={`/gallery/${encodeURIComponent(id)}?from=final`}>View final score</Link>}
      {final && data.history.length > 0 && <details><summary>Finalized score history</summary>
        <ul>{data.history.map((item) => <li key={item.version}>
          Version {item.version} · {formatJudgingScore(item.total)} · {dateTime(item.recordedAt)}{item.reason ? ` · ${item.reason}` : ""}
        </li>)}</ul>
      </details>}
    </>}
    {action.error && <p className="field-error" role="alert">{action.error}</p>}
  </section>;
}

export function ClientWorkflowView({ view }: { view: "dashboard" | "schedule" | "ranking" | "winners" | "judge" }) {
  const { data, error, refresh } = useAdminData<Workflow>("/workflow");
  const rounds = useAdminData<{ rows: Round[] }>(view === "schedule" ? "/rounds" : null);
  const action = useWorkflowAction(refresh);
  const current = data?.publication;
  const scheduleWeeks = data?.weeks.length ? data.weeks : (rounds.data?.rows ?? [])
    .map(({ number, opensAt, closesAt }) => ({ week: number, opensAt, closesAt, publishAfter: "", limit: undefined }));
  const scheduleFields = [
    ["startsAt", "Competition starts"], ["endsAt", "Competition ends"], ["finalOpensAt", "Final judging opens"],
    ["finalClosesAt", "Final judging closes"], ["resultsAt", "Final announcement opens"],
  ] as const;
  function ist(value?: string) {
    return value ? new Date(Date.parse(value) + 330 * 60_000).toISOString().slice(0, 16) : "";
  }
  function saveSchedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const stamp = (name: string) => String(form.get(name)) + "+05:30";
    try {
      void action.act("/workflow/schedule", {
        ...Object.fromEntries(scheduleFields.map(([key]) => [key, stamp(key)])),
        weeks: scheduleWeeks.map(({ week }) => ({ week, opensAt: stamp(`opens-${week}`), closesAt: stamp(`closes-${week}`),
          publishAfter: stamp(`publishes-${week}`), limit: Number(form.get(`limit-${week}`)) })),
        prizes: String(form.get("prizes") ?? "").split("\n").map((line) => line.trim()).filter(Boolean),
        sponsors: JSON.parse(String(form.get("sponsors") || "[]")),
      });
    } catch { action.setError("Enter approved sponsors as a valid JSON list."); }
  }
  function selectWinners(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void action.act("/workflow/final", { action: "save", version: current?.version ?? 0, entryIds: form.getAll("winner"),
      resolution: String(form.get("resolution") ?? "") });
  }
  const titles = { dashboard: "Judging progress", schedule: "Demo rounds and schedule", ranking: "Overall final ranking",
    winners: "Final winners", judge: "Final Judging" };
  return <>
    <PageHeading title={titles[view]}>Temporary demo competition</PageHeading>
    {!data ? <DataState error={error} retry={refresh} /> : <>
      {!data.event && <p className="panel inset">The demo schedule has not been configured.</p>}
      {["dashboard","schedule"].includes(view) && <div className="round-grid">
        {data.weeks.map((week) => <section className="panel inset" key={week.week}>
          <h2>Week {week.week}</h2><p>{dateTime(week.opensAt)} – {dateTime(week.closesAt)} IST</p>
          <p>{week.total} submitted · {week.pending} pending · {week.shortlisted}/{week.limit} shortlisted</p>
          {week.publishedAt ? <p>Shortlist published</p> : <p>Publication opens {dateTime(week.publishAfter)} IST</p>}
          {view === "schedule" && !week.publishedAt && <button type="button" className="button button--secondary" disabled={action.busy}
            onClick={() => void action.act(`/workflow/shortlist/${week.week}/publish`)}>Publish shortlist</button>}
          <Link className="text-link" href={`/gallery?round=${week.week}`}>Review Week {week.week} entries</Link>
        </section>)}
      </div>}
      {view === "schedule" && <form className="panel inset form-stack" onSubmit={saveSchedule}>
        <h2>Configure demo schedule</h2>
        <div className="form-grid">{scheduleFields.map(([key, label]) =>
          <label key={key}>{label} (IST)<input type="datetime-local" name={key} required defaultValue={ist(data.event?.[key])} /></label>)}</div>
        {scheduleWeeks.map(({ week, opensAt, closesAt, publishAfter, limit }) => <fieldset className="form-grid" key={week}>
          <legend>Week {week}</legend>
          <label>Submissions open (IST)<input type="datetime-local" name={`opens-${week}`} required defaultValue={ist(opensAt)} /></label>
          <label>Submissions close (IST)<input type="datetime-local" name={`closes-${week}`} required defaultValue={ist(closesAt)} /></label>
          <label>Shortlist publication (IST)<input type="datetime-local" name={`publishes-${week}`} required defaultValue={ist(publishAfter)} /></label>
          <label>Shortlist limit<input type="number" min={1} max={10000} name={`limit-${week}`} required defaultValue={limit} /></label>
        </fieldset>)}
        <label>Approved prize or gift hamper details (one line per place)
          <textarea name="prizes" rows={3} defaultValue={data.event?.prizes.join("\n")} /></label>
        <label>Approved sponsors (JSON list of name, logo and optional link)
          <textarea name="sponsors" rows={3} spellCheck={false} defaultValue={JSON.stringify(data.event?.sponsors ?? [])} /></label>
        <button type="submit" className="button button--primary" disabled={action.busy || !scheduleWeeks.length}>Save demo schedule</button>
      </form>}
      {["dashboard","judge"].includes(view) && <section className="panel inset"><h2>Final judging</h2>
        <p>{data.finalPool.length - data.pendingFinal} of {data.finalPool.length} finalized</p>
        {view === "judge" && <ul className="detail-list">{data.finalPool.map((entry) =>
          <li key={entry.submissionId}><Link className="text-link" href={`/gallery/${entry.submissionId}?from=final`}>{entry.submissionId}</Link></li>)}</ul>}
        {view === "dashboard" && <p>{data.published?.length ?? 0} final winners published</p>}
      </section>}
      {view === "ranking" && <section className="panel inset">
        <p>{data.pendingFinal} entries awaiting a finalized score</p>
        {data.ranking.length ? <ol>{data.ranking.map((row) => <li key={row.participantId}>
          {row.rank}. {row.participantId} · {row.entryIds.join(", ")} · {formatJudgingScore(row.average)}</li>)}</ol> : <p>No final scores yet.</p>}
      </section>}
      {view === "winners" && <section className="panel inset">
        {(data.published ?? []).map((entry, index) => <p key={entry.participantId}>
          {["First Prize","Second Prize","Third Prize"][index]} · {entry.submissionId} · <a className="text-link"
            href={`/api/admin/workflow/final/certificate/${index + 1}`}>Download published certificate</a></p>)}
        {current?.state !== "PUBLISHED" && (data.ranking.length < 3 || data.pendingFinal ? <p>Wait for three eligible participants and completed judging.</p> :
          <form className="form-stack" onSubmit={selectWinners} key={current?.version ?? 0}>
            {["First Prize","Second Prize","Third Prize"].map((label, index) => <label key={label}>{label}
              <select name="winner" required defaultValue={current?.winners[index]?.submissionId ?? ""}><option value="">Select entry</option>
                {data.ranking.filter((row) => row.rank === data.ranking[index].rank).flatMap((row) => row.entryIds).map((id) =>
                  <option value={id} key={id}>{id}</option>)}</select>
            </label>)}
            <label>Tie resolution (when required)<textarea name="resolution" maxLength={1000} defaultValue={current?.resolution} /></label>
            <button className="button button--primary" disabled={action.busy}>Save selection</button>
            {current?.state === "DRAFT" && current.winners.length === 3 && <button type="button" className="button button--secondary" disabled={action.busy}
              onClick={() => void action.act("/workflow/final", { action: "approve", version: current.version })}>Approve final winners</button>}
            {current?.state === "APPROVED" && <button type="button" className="button button--secondary" disabled={action.busy}
              onClick={() => void action.act("/workflow/final", { action: "publish", version: current.version })}>Publish final winners</button>}
          </form>)}
      </section>}
    </>}
    {action.error && <p className="field-error" role="alert">{action.error}</p>}
  </>;
}
