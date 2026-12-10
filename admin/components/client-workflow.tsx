"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { AdminError, adminRequest, dateTime, type Round } from "../lib/api";
import { DataState, PrivatePhoto, useAdminData } from "./live";
import { Modal, PageHeading } from "./ui";
import { ScoreForm, type Criterion, type Score } from "./judging-score";
import { formatJudgingScore } from "../lib/judging-scale";

type PublishedEntry = { participantId: string; submissionId: string };
type Workflow = {
  event?: { startsAt: string; endsAt: string; finalOpensAt: string; finalClosesAt: string; resultsAt: string; prizes: string[]; sponsors: unknown[] };
  weeks: { week: number; opensAt: string; closesAt: string; publishAfter: string; limit: number; total: number; pending: number;
    shortlisted: number; publishedAt: string | null; completed?: number; eligible?: number; canPublish?: boolean;
    entries?: PublishedEntry[] | null; submissionStatus?: string; judgingStatus?: string; publicationState?: string }[];
  finalPool: PublishedEntry[];
  pendingFinal: number;
  ranking: { participantId: string; entryIds: string[]; rank: number; average: number; name?: string }[];
  publication?: { version: number; state: string; winners: PublishedEntry[]; resolution: string };
  published?: PublishedEntry[];
  scored?: boolean;
  canAssign?: boolean;
  canPublishFinal?: boolean;
};

function useWorkflowAction(refresh: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  async function act(path: string, data: unknown = {}) {
    if (busy) return;
    setBusy(true); setError(""); setSuccess("");
    try {
      await adminRequest(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      refresh();
      setSuccess(path.endsWith("/publish") || (data as { action?: string }).action === "publish" ? "Published successfully." : "Changes saved.");
      return true;
    } catch (failure) {
      const messages: Record<string,string> = { SHORTLIST_NOT_READY: "Wait until submissions close, publication opens and all entries are scored.",
        SHORTLIST_APPROVAL_REQUIRED: "The recommendations changed. Refresh and approve the shortlist again.",
        RESULT_CHANGED: "The scores or results changed. Refresh and review the latest version.",
        INVALID_SCHEDULE: "Check the date ranges, overlaps and shortlist limits.", SCHEDULE_LOCKED: "Published rounds cannot be rescheduled.",
        RESULT_NOT_READY: "Check the publication window and confirm all weekly shortlists are published.",
        INVALID_SELECTION: "Select distinct participants in ranking order.", TIE_REQUIRES_REVIEW: "Record the reason for resolving the tied scores." };
      setError((failure instanceof AdminError && failure.code ? messages[failure.code] : undefined) ??
        "Could not save. Check permissions and the latest status, then retry.");
      return false;
    }
    finally { setBusy(false); }
  }
  return { act, busy, error, setError, success };
}

export function ClientEntryReview({ id, judge, final, scored }: { id: string; judge: boolean; final: boolean; scored?: boolean }) {
  const path = `/workflow/entry/${encodeURIComponent(id)}`;
  const [saved, setSaved] = useState<{ id: string; score: Score }>();
  const { data, error, refresh } = useAdminData<{
    status: string; shortlisted: number; limit?: number; eligible: boolean; canShortlist: boolean; canScore: boolean;
    score?: Score; scores: Score[]; rubric: Criterion[]; history: { version: number; total: number; reason: string | null; recordedAt: string }[];
  }>(path);
  const action = useWorkflowAction(refresh);
  const weeklyStatus = saved?.id === id ? (saved.score.finalizedAt ? "Scored" : "Draft Score") : data?.status;
  if (scored) return <section className="panel inset">
    <h2>Weekly score</h2>
    {!data ? <DataState error={error} retry={refresh} /> : <>
      <p role="status">{weeklyStatus}</p>
      {judge && data.canScore ? <ScoreForm key={id} path={path} rubric={data.rubric} initial={data.score ?? null} allowRevision final
        onSaved={(score) => setSaved({ id, score })} /> :
        judge ? <p>{data.score ? formatJudgingScore(data.score.total) : "Scoring is outside the configured review window."}</p> :
          data.scores.map((score) => <div key={score.version}><p>Weighted score {formatJudgingScore(score.total)}</p>
            <dl className="detail-grid compact">{data.rubric.map(({ key, label,weight }) => <div key={key}><dt>{label} ({weight}%)</dt>
              <dd>{score.marks[key] == null ? "—" : formatJudgingScore(score.marks[key])}</dd></div>)}</dl>
            {score.comments && <p>{score.comments}</p>}</div>)}
      {data.history.length > 0 && <details><summary>Score revision history</summary><ul>{data.history.map((item) => <li key={item.version}>
        {dateTime(item.recordedAt)} · {formatJudgingScore(item.total)}{item.reason ? ` · ${item.reason}` : ""}</li>)}</ul></details>}
    </>}
  </section>;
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

function ScoredShortlist({ week, refreshOverview }: { week: number; refreshOverview(): void }) {
  const path = `/workflow/shortlist/${week}`;
  const { data, error, refresh } = useAdminData<{
    limit: number; pending: number; eligible: number; recommended: string[]; version: number; state: string; canPublish: boolean;
    entries: { participantId: string; name: string; submissionId: string; score: number | null; rank: number | null; status: string }[];
  }>(path);
  const action = useWorkflowAction(() => { refresh(); refreshOverview(); });
  const [confirmation, setConfirmation] = useState<"approve" | "publish">();
  return <section className="panel inset">
    <h2>Week {week} shortlist review</h2>
    {!data ? <DataState error={error} retry={refresh} /> : <>
      <p>{data.recommended.length} recommended · {data.eligible} eligible participants · {data.limit} places</p>
      <p>{data.pending ? `${data.pending} entries still need a finalized score.` : data.state === "PUBLISHED" ?
        "The shortlist is published." : !data.canPublish ? "Approval and publication require the configured publication window and permissions." :
        data.state === "APPROVED" ? "The shortlist is approved and ready to publish." : "Review the recommended entries before approval."}</p>
      {data.entries.length > 0 && <div className="table-scroll" role="region" aria-label={`Week ${week} ranked entries`} tabIndex={0}><table>
        <thead><tr><th>Rank</th><th>Registration ID</th><th>Participant name</th><th>Entry</th><th>Score</th><th>Status</th></tr></thead>
        <tbody>{data.entries.map((entry) => <tr key={entry.submissionId}>
          <td>{entry.rank ?? "—"}</td><td>{entry.participantId}</td><td>{entry.name}</td>
          <td><Link className="text-link" href={`/gallery/${entry.submissionId}`}>{entry.submissionId}</Link></td>
          <td>{entry.score == null ? "—" : formatJudgingScore(entry.score)}</td>
          <td>{data.recommended.includes(entry.submissionId) ? "Recommended" : entry.status}</td>
        </tr>)}</tbody>
      </table></div>}
      <div className="form-actions">
        <button type="button" className="button button--secondary" disabled={!data.canPublish || data.state !== "REVIEW" || action.busy}
          onClick={() => setConfirmation("approve")}>Approve shortlist</button>
        <button type="button" className="button button--primary" disabled={!data.canPublish || data.state !== "APPROVED" || action.busy}
          onClick={() => setConfirmation("publish")}>Publish shortlist</button>
      </div>
      {confirmation && <Modal title={confirmation === "publish" ? "Publish shortlist?" : "Approve shortlist?"} onClose={() => setConfirmation(undefined)}>
        <p>Week {week} · {data.recommended.length} shortlisted participants</p>
        <button type="button" className="button button--primary" disabled={action.busy} onClick={() => {
          void action.act(`${path}/${confirmation}`, { version: data.version }).then((saved) => { if (saved) setConfirmation(undefined); });
        }}>{confirmation === "publish" ? "Confirm publication" : "Confirm approval"}</button>
        {action.error && <p className="field-error" role="alert">{action.error}</p>}
      </Modal>}
    </>}
    {action.success && <p role="status">{action.success}</p>}
  </section>;
}

export function ClientWorkflowView({ view }: { view: "dashboard" | "schedule" | "ranking" | "winners" | "judge" }) {
  const { data, error, refresh } = useAdminData<Workflow>("/workflow");
  const rounds = useAdminData<{ rows: Round[] }>(view === "schedule" ? "/rounds" : null);
  const action = useWorkflowAction(refresh);
  const [preview, setPreview] = useState<number>();
  const [editing, setEditing] = useState(false);
  const [confirmFinal, setConfirmFinal] = useState(false);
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
      }).then((saved) => { if (saved) setEditing(false); });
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
  const combined = data?.scored && (view === "ranking" || view === "winners");
  return <>
    <PageHeading title={titles[view]}>Temporary demo competition</PageHeading>
    {!data ? <DataState error={error} retry={refresh} /> : <>
      {!data.event && <p className="panel inset">The demo schedule has not been configured.</p>}
      {view === "schedule" && data.event && <section className="panel inset">
        <div className="section-header"><h2>Competition overview</h2>
          <button type="button" className="button button--secondary" onClick={() => setEditing(!editing)}>{editing ? "Cancel" : "Edit schedule"}</button></div>
        <dl className="detail-grid compact">
          <div><dt>Starts (IST)</dt><dd>{dateTime(data.event.startsAt)}</dd></div>
          <div><dt>Ends (IST)</dt><dd>{dateTime(data.event.endsAt)}</dd></div>
          <div><dt>Submission status</dt><dd>{data.weeks.find((week) => week.submissionStatus === "Submissions Open")
            ? `Week ${data.weeks.find((week) => week.submissionStatus === "Submissions Open")!.week} open` : "No week currently open"}</dd></div>
          <div><dt>Final results open (IST)</dt><dd>{dateTime(data.event.resultsAt)}</dd></div>
        </dl>
      </section>}
      {["dashboard","schedule"].includes(view) && <div className="round-grid">
        {data.weeks.map((week) => <section className="panel inset" key={week.week}>
          <h2>Week {week.week}</h2><p>{dateTime(week.opensAt)} – {dateTime(week.closesAt)} IST</p>
          {data.scored && <p><strong>{week.submissionStatus}</strong> · {week.judgingStatus}</p>}
          <p>{week.total} submitted · {week.completed ?? week.total - week.pending} reviewed · {week.pending} pending</p>
          <p>{week.shortlisted}/{week.limit} {data.scored ? "recommended" : "shortlisted"}
            {week.publishedAt && data.scored ? ` · ${week.entries?.length ?? 0} published` : ""}</p>
          <p>Publication opens {dateTime(week.publishAfter)} IST</p>
          <p>{week.publicationState === "APPROVED" ? "Approved for publication" :
            week.publicationState === "PUBLISHED" || (!data.scored && week.publishedAt) ? "Shortlist published" :
            week.canPublish ? "Ready for shortlist approval" :
            week.publishedAt ? "Changes require review · previous shortlist remains published" : "Awaiting publication"}</p>
          {view === "schedule" && !data.scored && !week.publishedAt && <button type="button" className="button button--secondary" disabled={action.busy}
            onClick={() => void action.act(`/workflow/shortlist/${week.week}/publish`)}>Publish shortlist</button>}
          <div className="form-actions">
            <Link className="button button--secondary" href={`/gallery?round=${week.week}`}>View entries</Link>
            {data.scored && <button type="button" className="button button--secondary"
              onClick={() => setPreview(preview === week.week ? undefined : week.week)}>{preview === week.week ? "Hide rankings" : "Review rankings"}</button>}
          </div>
        </section>)}
      </div>}
      {data.scored && preview !== undefined && <ScoredShortlist key={preview} week={preview} refreshOverview={refresh} />}
      {view === "schedule" && (editing || !data.event) && <form className="panel inset form-stack" onSubmit={saveSchedule}>
        <h2>Configure demo schedule</h2>
        <fieldset className="form-grid"><legend>Competition settings</legend>{scheduleFields.slice(0,2).map(([key, label]) =>
          <label key={key}>{label} (IST)<input type="datetime-local" name={key} required defaultValue={ist(data.event?.[key])} /></label>)}</fieldset>
        {data.scored && <p>Judges can review assigned entries after submissions close, until demo access ends.</p>}
        {scheduleWeeks.map(({ week, opensAt, closesAt, publishAfter, limit }) => <fieldset className="form-grid" key={week}>
          <legend>Week {week}</legend>
          <label>Submissions open (IST)<input type="datetime-local" name={`opens-${week}`} required defaultValue={ist(opensAt)} /></label>
          <label>Submissions close (IST)<input type="datetime-local" name={`closes-${week}`} required defaultValue={ist(closesAt)} /></label>
          <label>Shortlist publication (IST)<input type="datetime-local" name={`publishes-${week}`} required defaultValue={ist(publishAfter)} /></label>
          <label>Shortlist limit<input type="number" min={1} max={10000} name={`limit-${week}`} required defaultValue={limit} /></label>
        </fieldset>)}
        <fieldset className="form-grid"><legend>Final ranking and publication</legend>{scheduleFields.slice(2).map(([key, label]) =>
          <label key={key}>{label} (IST)<input type="datetime-local" name={key} required defaultValue={ist(data.event?.[key])} /></label>)}</fieldset>
        <label>Approved prize or gift hamper details (one line per place)
          <textarea name="prizes" rows={3} defaultValue={data.event?.prizes.join("\n")} /></label>
        <label>Approved sponsors (JSON list of name, logo and optional link)
          <textarea name="sponsors" rows={3} spellCheck={false} defaultValue={JSON.stringify(data.event?.sponsors ?? [])} /></label>
        <div className="form-actions">
          <button type="submit" className="button button--primary" disabled={action.busy || !scheduleWeeks.length}>Save changes</button>
          {data.event && <button type="button" className="button button--secondary" onClick={() => setEditing(false)}>Cancel</button>}
        </div>
      </form>}
      {["dashboard","judge"].includes(view) && <section className="panel inset"><h2>{data.scored ? "Publication progress" : "Final judging"}</h2>
        <p>{data.scored ? `${data.weeks.filter((week) => week.publishedAt).length} of ${data.weeks.length} weekly shortlists published` :
          `${data.finalPool.length - data.pendingFinal} of ${data.finalPool.length} finalized`}</p>
        {view === "judge" && <ul className="detail-list">{data.finalPool.map((entry) =>
          <li key={entry.submissionId}><Link className="text-link" href={`/gallery/${entry.submissionId}?from=final`}>{entry.submissionId}</Link></li>)}</ul>}
        {view === "dashboard" && <p>{data.published?.length ?? 0} final winners published</p>}
      </section>}
      {combined && <section className="panel table-panel"><div className="section-header"><h2>Combined ranking</h2></div>
        {data.ranking.length ? <div className="table-scroll" role="region" aria-label="Combined final ranking" tabIndex={0}><table>
          <thead><tr><th>Rank</th><th>Registration ID</th><th>Participant name</th><th>Entry</th><th>Week</th><th>Kolam photo</th><th>Score</th><th>Prize status</th></tr></thead>
          <tbody>{data.ranking.map((row) => row.entryIds.map((id) => {
            const published = data.published?.findIndex((entry) => entry.submissionId === id) ?? -1;
            const selected = current?.winners.findIndex((entry) => entry.submissionId === id) ?? -1;
            return <tr key={id}><th scope="row">{row.rank}</th><td>{row.participantId}</td><td>{row.name}</td>
              <td><Link className="text-link" href={`/gallery/${id}`}>{id}</Link></td><td>{id.match(/-W(\d+)-/)?.[1] ?? "—"}</td>
              <td><div className="workflow-thumbnail"><PrivatePhoto id={id} kind="MAIN" /></div></td>
              <td>{formatJudgingScore(row.average)}</td><td>{published >= 0 ? `Prize ${published+1} published` : selected >= 0 ? `Prize ${selected+1} selected` : "Unassigned"}</td></tr>;
          }))}</tbody>
        </table></div> : <p className="inset">Publish all weekly shortlists to see the combined ranking.</p>}
      </section>}
      {view === "ranking" && !combined && <section className="panel inset">
        <p>{data.pendingFinal} entries awaiting a finalized score</p>
        {data.ranking.length ? <ol>{data.ranking.map((row) => <li key={row.participantId}>
          {row.rank}. {row.participantId} · {row.entryIds.join(", ")} · {formatJudgingScore(row.average)}</li>)}</ol> : <p>No final scores yet.</p>}
      </section>}
      {view === "winners" && <section className="panel inset">
        {(data.published ?? []).map((entry, index) => <p key={entry.participantId}>
          {["First Prize","Second Prize","Third Prize"][index]} · {entry.submissionId} · <a className="text-link"
            href={`/api/admin/workflow/final/certificate/${index + 1}`}>Download published certificate</a></p>)}
        {current?.state !== "PUBLISHED" && (data.ranking.length < 3 || data.pendingFinal || data.scored && !data.canAssign ? <p>Winner assignment requires three eligible participants, completed judging, all weekly shortlists and the configured review window.</p> :
          <form className="form-stack" onSubmit={selectWinners} key={current?.version ?? 0}>
            {["First Prize","Second Prize","Third Prize"].map((label, index) => <label key={label}>{label}
              <select name="winner" required defaultValue={current?.winners[index]?.submissionId ??
                (data.scored && data.ranking.filter((row) => row.rank === data.ranking[index].rank).length === 1 ? data.ranking[index].entryIds[0] : "")}><option value="">Select entry</option>
                {data.ranking.filter((row) => row.rank === data.ranking[index].rank).flatMap((row) => row.entryIds).map((id) =>
                  <option value={id} key={id}>{id}{data.ranking.find((row) => row.entryIds.includes(id))?.name ? ` · ${data.ranking.find((row) => row.entryIds.includes(id))?.name}` : ""}</option>)}</select>
            </label>)}
            <label>Tie resolution (when required)<textarea name="resolution" maxLength={1000} defaultValue={current?.resolution} /></label>
            <button className="button button--primary" disabled={action.busy}>Save selection</button>
            {current?.state === "DRAFT" && current.winners.length === 3 && <button type="button" className="button button--secondary" disabled={action.busy}
              onClick={() => void action.act("/workflow/final", { action: "approve", version: current.version })}>Approve final winners</button>}
            {current?.state === "APPROVED" && <>
              <p>Approved prize order: {current.winners.map((winner) => winner.submissionId).join(" · ")}</p>
              {data.scored && !data.canPublishFinal && <p>Publication is restricted to the configured final announcement window.</p>}
              <button type="button" className="button button--secondary" disabled={action.busy || data.scored && !data.canPublishFinal}
                onClick={() => setConfirmFinal(true)}>Publish final winners</button>
            </>}
          </form>)}
      </section>}
    </>}
    {confirmFinal && current?.state === "APPROVED" && <Modal title="Publish final winners?" onClose={() => setConfirmFinal(false)}>
      <p>The approved prizes will appear on the website and the winners will be able to download certificates.</p>
      <button className="button button--primary" disabled={action.busy} onClick={() => {
        void action.act("/workflow/final", { action: "publish", version: current.version }).then((saved) => { if (saved) setConfirmFinal(false); });
      }}>Confirm publication</button>
      {action.error && <p className="field-error" role="alert">{action.error}</p>}
    </Modal>}
    {action.error && <p className="field-error" role="alert">{action.error}</p>}
    {action.success && <p role="status">{action.success}</p>}
  </>;
}
