"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { AdminError, adminRequest, dateTime, type Round } from "../lib/api";
import { DataState, PrivatePhoto, useAdminData } from "./live";
import { EmptyState, Modal, PageHeading, Status } from "./ui";
import { ScoreForm, type Criterion, type Score } from "./judging-score";
import { formatJudgingScore } from "../lib/judging-scale";
import { PublishedWinnerCertificates, prizePosition } from "./published-winner-certificates";
import { useCompetitionSelection } from "./shell";
import { InstagramVerification, instagramStatusLabels, type InstagramProfile, type InstagramStatus } from "./instagram-verification";

type PublishedEntry = { participantId: string; submissionId: string };
type Workflow = {
  revised?: boolean;
  instagramProfiles?: InstagramProfile[];
  finalRound?: { week: number; opensAt: string; closesAt: string; publishAfter: string; limit: number };
  eligibleFinalCount?: number;
  finalShortlistPublished?: boolean;
  awardRanking?: { participantId: string; entryIds: string[]; rank: number; average: number; name?: string }[];
  competitionId?: string;
  event?: { status?:string; instagramRequired?:boolean; startsAt: string; endsAt: string; finalOpensAt: string; finalClosesAt: string; resultsAt: string; prizes: string[]; sponsors: unknown[] };
  weeks: { week: number; opensAt: string; closesAt: string; publishAfter: string; limit: number; total: number; pending: number;
    shortlisted: number; publishedAt: string | null; completed?: number; eligible?: number; canPublish?: boolean;
    entries?: PublishedEntry[] | null; submissionStatus?: string; judgingStatus?: string; publicationState?: string }[];
  finalPool: PublishedEntry[];
  pendingFinal: number;
  ranking: { participantId: string; entryIds: string[]; rank: number; average: number; name?: string }[];
  publication?: { version: number; state: string; winners: PublishedEntry[]; resolution: string };
  published?: PublishedEntry[];
  scored?: boolean;
  winnerCount?: number;
  deadline?: string | null;
  canEditSchedule?: boolean;
  canEditOwnedSchedule?: boolean;
  entryWeeks?: Record<string,number>;
  canAssign?: boolean;
  canPublishFinal?: boolean;
};

const shortlistChanges: Record<string,string> = {
  SHORTLIST_LIMIT_CHANGED: "The weekly shortlist limit changed. Review the current recommendations and select entries within the new limit.",
  SHORTLIST_RECOMMENDATIONS_CHANGED: "The eligible recommendations changed. Review the updated rankings and select the entries again.",
  SHORTLIST_SCORES_CHANGED: "The selected entries’ finalized scores changed. Review the new scores and save the selection again.",
};

function useWorkflowAction(refresh: () => void, competitionId?: string, onStale?: () => void) {
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [fields, setFields] = useState<Record<string,string>>({});
  async function act(path: string, data: unknown = {}) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true); setError(""); setSuccess(""); setFields({});
    try {
      const result = await adminRequest<{replacement?:string}>(path, { method:"POST",headers:{ "Content-Type":"application/json",...(competitionId ? { "X-RIO-Competition":competitionId } : {}) },
        body:JSON.stringify(data) });
      refresh();
      setSuccess(path.endsWith("/skip") ? result?.replacement ? `Skipped for this round. Added ${result.replacement} as the next eligible candidate.` :
        "Skipped for this round. No eligible replacement is available." : path.endsWith("/publish") || (data as { action?: string }).action === "publish" ? "Published successfully." : "Changes saved.");
      return true;
    } catch (failure) {
      if (failure instanceof AdminError && failure.fields) setFields(failure.fields);
      const code = failure instanceof AdminError ? failure.code : undefined;
      if (onStale && code && (Object.hasOwn(shortlistChanges,code) || ["RESULT_CHANGED","INVALID_SHORTLIST","SHORTLIST_NOT_READY","SHORTLIST_SELECTION_REQUIRED","SHORTLIST_VERIFICATION_REQUIRED"].includes(code))) {
        onStale();
        refresh();
      }
      const messages: Record<string,string> = { ...shortlistChanges, SHORTLIST_NOT_READY: "Wait until submissions close, publication opens and all entries are scored.",
        SHORTLIST_VERIFICATION_REQUIRED: "Verify every selected participant before publishing the shortlist.",
        SHORTLIST_INCOMPLETE: "Fill the remaining places with eligible candidates before publishing.",
        SHORTLIST_SELECTION_REQUIRED: "Choose at least one eligible entry before publishing.",
        INVALID_SHORTLIST: "Choose eligible entries within the shortlist limit. Automatic selection must match the current recommendations.",
        SHORTLIST_SHORTFALL_CONFIRMATION: "Confirm that you want to publish fewer entries than the configured shortlist limit.",
        RESULT_CHANGED: "The saved selection or results changed. Review the latest version before confirming again.",
        INVALID_SCHEDULE: "Check the date ranges, overlaps and shortlist limits.", SCHEDULE_LOCKED: "Published rounds cannot be rescheduled.",
        RESULT_NOT_READY: "Check the publication window and confirm all weekly shortlists are published.",
        UPLOAD_IN_PROGRESS: "An upload is still processing. Retry once it finishes.",
        ROUNDS_SETUP_REQUIRED: "The schedule must include all current rounds.",
        INVALID_SELECTION: "Recheck finalist eligibility and the prize assignments, then save the selection again.",
        DUPLICATE_PARTICIPANT: "Assign only one prize to each participant.",
        INVALID_NAME_CONSENT: "Review which winners consented to public name display.", TIE_REQUIRES_REVIEW: "Record the reason for resolving the tied scores." };
      setError((failure instanceof AdminError && (failure.fields ? Object.values(failure.fields)[0] : failure.code ? messages[failure.code] : undefined)) ||
        "Could not save. Check permissions and the latest status, then retry.");
      return false;
    }
    finally { inFlight.current = false; setBusy(false); }
  }
  return { act, busy, error, setError, success, fields, setFields };
}

export function ClientEntryReview({ id, judge, final, scored, root = "" }: { id: string; root?:string; judge: boolean; final: boolean; scored?: boolean }) {
  const path = `${root}/workflow/entry/${encodeURIComponent(id)}`;
  const [saved, setSaved] = useState<{ id: string; score: Score }>();
  const { data, error, refresh } = useAdminData<{
    status: string; shortlisted: number; limit?: number; eligible: boolean; canShortlist: boolean; canScore: boolean;
    scale?: string; final?: boolean; score?: Score; scores: Score[]; rubric: Criterion[]; history: { version: number; total: number; reason: string | null; recordedAt: string }[];
    correction?: { judgeId:string;version:number;reason:string;total:number };
  }>(path);
  const action = useWorkflowAction(refresh);
  const weeklyStatus = saved?.id === id ? (saved.score.finalizedAt ? "Scored" : "Draft Score") : data?.status;
  if (scored) return <section className="panel inset">
    <h2>{data?.final ? "Final-round score" : "Round score"}</h2>
    {!data ? <DataState error={error} retry={refresh} /> : <>
      <p role="status">{weeklyStatus}</p>
      {judge && data.canScore && !data.correction ? <ScoreForm key={id} path={path} rubric={data.rubric} scale={data.scale} initial={data.score ?? null} allowRevision final
        onSaved={(score) => { setSaved({ id, score });refresh(); }} /> :
        judge ? <p>{data.score ? formatJudgingScore(data.score.total) : "Scoring is outside the configured review window."}</p> :
          data.scores.map((score) => <div key={score.version}><p>Weighted score {formatJudgingScore(score.total)}</p>
            <dl className="detail-grid compact">{data.rubric.map(({ key, label,weight }) => <div key={key}><dt>{label} ({weight}%)</dt>
              <dd>{score.marks[key] == null ? "—" : formatJudgingScore(score.marks[key])}</dd></div>)}</dl>
            {score.comments && <p>{score.comments}</p>}</div>)}
      {data.correction && <div className="panel inset"><p>Correction pending · {formatJudgingScore(data.correction.total)}</p><p>{data.correction.reason}</p>
        {!judge && !root && <button type="button" className="button button--secondary" disabled={action.busy}
          onClick={() => void action.act(path+"/approve-correction",data.correction)}>Approve correction</button>}
      </div>}
      {action.error && <p className="field-error" role="alert">{action.error}</p>}
      {data.history.length > 0 && <details><summary>Score revision history</summary><ul>{data.history.map((item) => <li key={item.version}>
        {dateTime(item.recordedAt)} · {formatJudgingScore(item.total)}{item.reason ? ` · ${item.reason}` : ""}</li>)}</ul></details>}
    </>}
  </section>;
  return <section className="panel inset">
    <h2>{final ? "Final judging" : "Weekly shortlisting"}</h2>
    {!data ? <DataState error={error} retry={refresh} /> : <>
      <p role="status">{data.status}{data.limit ? ` · ${data.shortlisted} of ${data.limit} shortlisted` : ""}</p>
      {!root && !final && data.canShortlist && <div className="form-actions">
        {data.status !== "Shortlisted" && <button className="button button--primary" disabled={action.busy}
          onClick={() => void action.act(path, { action: "shortlist" })}>Shortlist</button>}
        {data.status !== "Not Shortlisted" && <button className="button button--secondary" disabled={action.busy}
          onClick={() => void action.act(path, { action: "remove" })}>{data.status === "Shortlisted" ? "Remove from shortlist" : "Mark not shortlisted"}</button>}
      </div>}
      {final && (judge && data.canScore ? <ScoreForm path={path} rubric={data.rubric} scale={data.scale} initial={data.score ?? null} allowRevision final />
        : !data.eligible ? <p>This entry is outside the published final judging pool.</p>
          : judge ? <p>{data.score ? `Final score: ${formatJudgingScore(data.score.total)}` : "Final judging is not open."}</p>
            : <p>{data.scores.length ? data.scores.map((score) => formatJudgingScore(score.total)).join(", ") : "Final score pending."}</p>)}
      {!root && !judge && !final && data.eligible && <Link className="text-link" href={`/gallery/${encodeURIComponent(id)}?from=final`}>View final score</Link>}
      {final && data.history.length > 0 && <details><summary>Finalized score history</summary>
        <ul>{data.history.map((item) => <li key={item.version}>
          Version {item.version} · {formatJudgingScore(item.total)} · {dateTime(item.recordedAt)}{item.reason ? ` · ${item.reason}` : ""}
        </li>)}</ul>
      </details>}
    </>}
    {action.error && <p className="field-error" role="alert">{action.error}</p>}
  </section>;
}

function ScoredShortlist({ week, revised }: { week: number | "final"; revised?: boolean }) {
  const path = `/workflow/shortlist/${week}`;
  const [filter,setFilter] = useState<"ALL"|"DRAFT"|InstagramStatus>("ALL");
  const [page,setPage] = useState(1);
  const { data, error, refresh } = useAdminData<{
    competitionId?: string;
    limit: number; pending: number; completed: number; eligible: number; recommended: string[]; selectable: string[]; selected: string[]; published: string[];
    version: number; state: string; canPublish: boolean; canSelect: boolean; canReopen: boolean; selectionIssue?: string;
    instagramRequired: boolean; profiles: InstagramProfile[]; verified: number; page: number; pages: number; counts: Record<InstagramStatus,number>;
    selectedRows: {participantId:string;name:string;submissionId:string;value?:{sum:number}}[];
    entries: { participantId: string; name: string; submissionId: string; score: number | null; rank: number | null; status: string; eligibleRank?:number; skipped?:boolean }[];
  }>(`${path}?page=${page}&filter=${filter}`);
  const [confirmation, setConfirmation] = useState(false);
  const [confirmShortfall,setConfirmShortfall] = useState(false);
  const [verificationMessage,setVerificationMessage] = useState("");
  const profiles = new Map(data?.profiles.map(profile=>[profile.publicId,profile]));
  const action = useWorkflowAction(refresh,data?.competitionId,() => setConfirmation(false));
  const selected = data?.selected ?? [];
  const published = data?.published ?? [];
  const showShortlistActions = data?.canSelect;
  const selectedRows = (data?.selectedRows ?? []).map(row=>({...row,score:row.value ? row.value.sum/1000 : null}));
  const verificationPending = Boolean(data?.instagramRequired && data.verified < selected.length);
  const missingPlaces = Boolean(data?.instagramRequired && selected.length < Math.min(data.limit,data.eligible));
  return <section className="panel inset">
    <h2>{week === "final" ? "Final round rankings" : `Week ${week} rankings`}</h2>
    {!data ? <DataState error={error} retry={refresh} /> : <>
      <p>{selected.length}/{data.limit} selected · {data.completed} scored · {data.pending} pending</p>
      {data.canSelect && data.recommended.length > 0 && <button type="button" className="button button--secondary"
        disabled={action.busy || (!data.selectionIssue && selected.length === data.recommended.length && data.recommended.every((id) => selected.includes(id)))}
        onClick={() => void action.act(`${path}/select`, { version:data.version, entryIds:data.recommended, automatic:true }).then(saved=>{if(saved && data.instagramRequired){setFilter("DRAFT");setPage(1);}})}>Select Top {data.limit}</button>}
      {data.canReopen && <button type="button" className="button button--secondary" disabled={action.busy}
        onClick={() => void action.act(`${path}/reopen`, {version:data.version})}>Prepare shortlist republication</button>}
      {data.instagramRequired && <div className="form-stack">
        <p>{data.eligible} draft candidates · {data.verified} of {selected.length} verified</p>
        <label>Instagram verification<select aria-label="Instagram verification" value={filter} onChange={e=>{setFilter(e.target.value as typeof filter);setPage(1);}}>
          <option value="ALL">All participants</option>
          <option value="DRAFT">Draft shortlist ({selected.length})</option>
          {(Object.keys(instagramStatusLabels) as InstagramStatus[]).map(status=><option key={status} value={status}>
            {instagramStatusLabels[status]} ({data.counts?.[status] ?? 0})
          </option>)}
        </select></label>
        {verificationMessage && <p role="status">{verificationMessage}</p>}
      </div>}
      <p>{data.pending ? "Provisional ranking. Finalize all reviews before publishing." : data.state === "PUBLISHED" ?
        <strong role="status">Shortlist published.</strong> : !data.canPublish ? "Publication opens after submissions close and the scheduled publication time arrives." :
        data.selectionIssue ? "Review the updated recommendations before publishing." :
        verificationPending ? "Verify every selected participant before publishing." :
        missingPlaces ? "Fill the remaining shortlist places before publishing." :
        selected.length || !data.recommended.length ? "Ready to publish." : "Select the recommended entries you want to publish."}</p>
      {data.selectionIssue && <p className="field-error" role="status">{shortlistChanges[data.selectionIssue]}</p>}
      {data.selectionIssue === "SHORTLIST_SCORES_CHANGED" && <button type="button" className="button button--secondary"
        disabled={action.busy || !data.canSelect} onClick={() => void action.act(`${path}/select`, { version:data.version, entryIds:selected })}>
        Save selection with updated scores
      </button>}
      {!data.entries.length ? <p>No submissions for this week.</p> : !data.completed ? <p>Rankings will appear after judging begins.</p> :
        <div className="table-scroll" role="region" aria-label={week === "final" ? "Final round ranked entries" : `Week ${week} ranked entries`} tabIndex={0}><table>
          <thead><tr><th>Rank</th><th>Registration ID</th><th>Participant name</th><th>Submission ID</th><th>Kolam photo</th>
            <th>Weighted score</th><th>Review</th>{data.instagramRequired && <><th>Eligible rank</th><th>Instagram verification</th></>}
            <th>Shortlist status</th><th>Entry</th>{showShortlistActions && <th>Shortlist action</th>}</tr></thead>
          <tbody>{data.entries.map((entry) => {
            const id = entry.submissionId;
            const profile = profiles.get(entry.participantId);
            const eligibleEntry = data.selectable.includes(id);
            const picked = selected.includes(id);
            const recommended = data.recommended.includes(id);
            const state = published.includes(id) && data.state === "PUBLISHED" ? "Published" : picked ? data.selectionIssue ? "Review selection" : "Selected" :
              published.includes(id) ? "Previously published" : recommended && data.state !== "PUBLISHED" ? "Recommended" : "Not selected";
            return <tr key={id}><th scope="row">{entry.rank}</th><td>{entry.participantId}</td><td>{entry.name}</td><td>{id}</td>
              <td><div className="workflow-thumbnail"><PrivatePhoto id={id} kind="MAIN" /></div></td>
              <td>{formatJudgingScore(entry.score!)}</td><td>{entry.status}</td>
              {data.instagramRequired && <><td>{entry.eligibleRank ?? "Ineligible"}</td><td>{profile && data.competitionId && <InstagramVerification
                profile={profile} competitionId={data.competitionId} onSaved={message=>{setVerificationMessage(message);refresh();}} />}</td></>}
              <td>{state}</td>
              <td className="ranking-action"><Link className="button button--secondary" href={`/gallery/${id}`}>View Entry</Link></td>
              {showShortlistActions && <td className="ranking-action">{entry.skipped ? <button type="button" className="button button--secondary" disabled={action.busy}
                onClick={()=>void action.act(`${path}/restore`,{version:data.version,participantId:entry.participantId})}>Restore candidate</button> : (eligibleEntry || picked) ? <><button type="button" className="button button--secondary" disabled={action.busy || !picked && selected.length>=data.limit}
                onClick={() => {
                  const eligible = selected.filter((value) => data.selectable.includes(value));
                  void action.act(`${path}/select`, { version:data.version,
                    entryIds:picked ? eligible.filter((value) => value !== id) : [...eligible,id] });
                }}>{picked ? "Remove" : "Shortlist"}</button>{picked && profile?.instagramStatus==="PENDING" && <button type="button" className="button button--secondary" disabled={action.busy}
                  onClick={()=>void action.act(`${path}/skip`,{version:data.version,participantId:entry.participantId})}>Skip unconfirmed candidate</button>}</> : data.instagramRequired ?
                  profile?.instagramStatus === "NOT_FOLLOWING" ? "Not eligible" : "Another entry ranks higher for this participant" : null}</td>}</tr>;
          })}</tbody>
        </table></div>}
      {data.pages > 1 && <div className="form-actions">
        <button type="button" className="button button--secondary" disabled={data.page<=1} onClick={()=>setPage(data.page-1)}>Previous page</button>
        <span>Page {data.page} of {data.pages}</span>
        <button type="button" className="button button--secondary" disabled={data.page>=data.pages} onClick={()=>setPage(data.page+1)}>Next page</button>
      </div>}
      {data.state !== "PUBLISHED" && <div className="form-actions shortlist-actions">
        <button type="button" className="button button--primary"
          disabled={missingPlaces || verificationPending || Boolean(data.selectionIssue) || !data.canPublish || data.state === "PUBLISHED" || action.busy || (!selected.length && data.recommended.length > 0)}
          onClick={() => {setConfirmShortfall(false);setConfirmation(true);}}>Publish shortlist</button>
      </div>}
      {confirmation && <Modal title={week === "final" ? "Publish final shortlist?" : `Publish round ${week} shortlist?`} className="shortlist-modal"
        onClose={() => { if (!action.busy) setConfirmation(false); }}>
        <p>{selected.length} shortlisted {selected.length === 1 ? "participant" : "participants"}</p>
        {data.instagramRequired && selected.length < data.limit && <label className="check-row">
          <input type="checkbox" checked={confirmShortfall} onChange={e=>setConfirmShortfall(e.target.checked)} />
          Publish {selected.length} of {data.limit} configured places.
        </label>}
        <p>{week === "final" ? "Publish these finalists before assigning final prizes." : revised
          ? "Publish these participants so they can enter the exclusive final round."
          : "Publish these entries to the competition website and include them in combined final judging."}</p>
        {selectedRows.length > 0 && <ul className="shortlist-preview" aria-label="Entries to publish">
          {selectedRows.map(({ submissionId, name, score }) => <li key={submissionId}>
            <div><strong>{name}</strong><span>{submissionId}</span></div>
            <span>{score === null ? "Score pending" : formatJudgingScore(score)}</span>
          </li>)}
        </ul>}
        {action.error && <p className="field-error" role="alert">{action.error}</p>}
        <div className="form-actions shortlist-actions" aria-busy={action.busy}>
          <button type="button" className="button button--secondary" disabled={action.busy} onClick={() => setConfirmation(false)}>Cancel</button>
          <button type="button" className="button button--primary" disabled={action.busy || verificationPending || data.instagramRequired && selected.length < data.limit && !confirmShortfall} onClick={() => {
            void action.act(`${path}/publish`, { version:data.version, confirmShortfall }).then((saved) => { if (saved) setConfirmation(false); });
          }}>{action.busy ? "Publishing…" : "Confirm & Publish"}</button>
        </div>
      </Modal>}
    </>}
    {action.error && !confirmation && <p className="field-error" role="alert">{action.error}</p>}
    {action.success && <p role="status">{action.success}</p>}
  </section>;
}
export function ClientWorkflowView({ view }: { view: "dashboard" | "schedule" | "ranking" | "winners" | "judge" }) {
  const { data, error, refresh } = useAdminData<Workflow>("/workflow");
  const rounds = useAdminData<{ rows: Round[] }>(view === "schedule" ? "/rounds" : null);
  const competition = useCompetitionSelection();
  const action = useWorkflowAction(refresh,data?.competitionId);
  const [selectedWeek, setSelectedWeek] = useState<number | "final">();
  const [editing, setEditing] = useState(false);
  const [confirmFinal, setConfirmFinal] = useState(false);
  const [winnerReviewMessage,setWinnerReviewMessage] = useState("");
  const [draft, setDraft] = useState<{ version: number; entries: string[] }>();
  const current = data?.publication;
  const version = current?.version ?? 0;
  const winnerLimit = data?.winnerCount ?? 3;
  const ranking = data?.awardRanking ?? data?.ranking ?? [];
  const slots = data?.scored ? Math.min(winnerLimit,ranking.length) : winnerLimit;
  const names = Array.from({ length:slots }, (_,index) => prizePosition(index+1));
  const eligibleAwardIds = new Set(ranking.flatMap(({entryIds})=>entryIds));
  const assigned = ((draft?.version === version ? draft.entries : current?.winners.map(({ submissionId }) => submissionId)) ?? [])
    .map(id => current?.state === "PUBLISHED" || eligibleAwardIds.has(id) ? id : "");
  const draftNeedsReview = Boolean(current && current.state !== "PUBLISHED" &&
    current.winners.some(({submissionId})=>!eligibleAwardIds.has(submissionId)));
  const suggestedFinalist = draftNeedsReview ? ranking.find(({entryIds}) => entryIds.every(id => !assigned.includes(id))) : undefined;
  const activeWeek = selectedWeek === "final" && data?.finalRound ? "final" : data?.weeks.find(({ week }) => week === selectedWeek)?.week ?? data?.weeks[0]?.week;
  const scheduleWeeks = data?.weeks.length ? data.weeks : (rounds.data?.rows ?? [])
    .map(({ number, opensAt, closesAt }) => ({ week: number, opensAt, closesAt, publishAfter: "", limit: undefined }));
  const scheduleFields = [
    ["startsAt", "Competition starts"], ["endsAt", "Competition ends"], ["finalOpensAt", data?.scored ? "Final award review opens" : "Final judging opens"],
    ["finalClosesAt", data?.scored ? "Final award review period ends" : "Final judging closes"], ["resultsAt", "Final announcement opens"],
  ] as const;
  function ist(value?: string) {
    return value ? new Date(Date.parse(value) + 330 * 60_000).toISOString().slice(0, 16) : "";
  }
  function scheduleInput(name: string, label: string, current?: string | number, numeric = false) {
    const fieldError = action.fields[name];
    return <label key={name}>{label}{numeric ? "" : " (IST)"}
      <input name={name} type={numeric ? "number" : "datetime-local"} defaultValue={numeric ? current : ist(String(current ?? ""))}
        required aria-invalid={Boolean(fieldError)} aria-describedby={fieldError ? `schedule-error-${name}` : undefined} />
      {fieldError && <span className="field-error" id={`schedule-error-${name}`}>{fieldError}</span>}
    </label>;
  }
  function saveSchedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const stamp = (name: string, saved?: string) => {
      const value = String(form.get(name) ?? "");
      return saved && value === ist(saved) ? saved : value ? value + "+05:30" : "";
    };
    try {
      void action.act("/workflow/schedule", {
        ...Object.fromEntries(scheduleFields.map(([key]) => [key, stamp(key,data?.event?.[key])])),
        ...(data?.deadline ? { accessUntil:stamp("accessUntil",data.deadline) } : {}),
        winnerCount: Number(form.get("winnerCount")),
        weeks: scheduleWeeks.map(({ week,opensAt,closesAt,publishAfter }) => ({ week, opensAt: stamp(`opens-${week}`,opensAt), closesAt: stamp(`closes-${week}`,closesAt),
          publishAfter: stamp(`publishes-${week}`,publishAfter), limit: Number(form.get(`limit-${week}`)) })),
        prizes: String(form.get("prizes") ?? "").split("\n").map((line) => line.trim()).filter(Boolean),
        sponsors: JSON.parse(String(form.get("sponsors") || "[]")),
      }).then((saved) => { if (saved) setEditing(false); });
    } catch {
      action.setFields({ sponsors:"Enter approved sponsors as a valid JSON list." });
      action.setError("Enter approved sponsors as a valid JSON list.");
    }
  }
  function selectWinners(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void action.act("/workflow/final", { action: "save", version, entryIds: data?.scored ? assigned : form.getAll("winner"),
      resolution: String(form.get("resolution") ?? "") });
  }
  const titles = { dashboard: "Judging progress", schedule: "Rounds & Schedule", ranking: "Weekly rankings",
    winners: "Final winners", judge: "Final Judging" };
  const combined = data?.scored && view === "winners";
  const competitionStatus = competition?.id === data?.competitionId ? competition?.status : data?.event?.status;
  const showAssignment = data?.canAssign && current?.state !== "PUBLISHED";
  return <>
    <PageHeading title={titles[view]} />
    {!data ? view==="schedule" && error===404 ? <section className="panel inset"><EmptyState title="No competition schedule" />
      <Link className="text-link" href="/competitions">View competitions</Link></section> : <DataState error={error} retry={refresh} /> : <>
      {!data.event && <p className="panel inset">The competition schedule has not been configured.</p>}
      {view === "schedule" && data.event && <section className="panel inset schedule-summary">
        <div className="section-header"><h2>Competition overview</h2>
          {data.competitionId && data.canEditOwnedSchedule
            ? <Link className="button button--secondary" href={`/competitions?editSchedule=${data.competitionId}`}>Edit schedule</Link>
            : !data.competitionId && data.canEditSchedule && !editing
              ? <button type="button" className="button button--secondary" onClick={() => setEditing(true)}>Edit schedule</button> : null}</div>
        <dl className="detail-grid schedule-values">
          <div><dt>Competition start (IST)</dt><dd>{dateTime(data.event.startsAt)}</dd></div>
          <div><dt>Competition end (IST)</dt><dd>{dateTime(data.event.endsAt)}</dd></div>
          <div><dt>{data.revised ? "General rounds" : "Configured weeks"}</dt><dd>{data.weeks.length}</dd></div>
          <div><dt>Final prizes</dt><dd>{winnerLimit}</dd></div>
          <div><dt>Final announcement (IST)</dt><dd>{dateTime(data.event.resultsAt)}</dd></div>
          <div><dt>Competition status</dt><dd><Status value={competitionStatus
            ? competitionStatus.charAt(0) + competitionStatus.slice(1).toLowerCase()
            : data.weeks.some((week) => week.submissionStatus==="Submissions Open") ? "Submissions open" : "Submissions closed"} /></dd></div>
        </dl>
        {data.competitionId && data.canEditOwnedSchedule===false &&
          <p className="muted small">This competition has ended or been archived. Its schedule is read-only.</p>}
      </section>}
      {["dashboard","schedule"].includes(view) && data.finalRound && <section className="panel inset">
        <h2>Exclusive final round</h2>
        <dl className="detail-grid">
          <div><dt>Eligible participants</dt><dd>{data.eligibleFinalCount}</dd></div>
          <div><dt>Submissions</dt><dd>{data.finalPool.length}</dd></div>
          <div><dt>Completed reviews</dt><dd>{data.finalPool.length - data.pendingFinal}</dd></div>
          <div><dt>Pending reviews</dt><dd>{data.pendingFinal}</dd></div>
          <div><dt>Submissions (IST)</dt><dd>{dateTime(data.finalRound.opensAt)} to {dateTime(data.finalRound.closesAt)}</dd></div>
          <div><dt>Final shortlist</dt><dd>{data.finalShortlistPublished ? "Published" : `Opens ${dateTime(data.finalRound.publishAfter)}`}</dd></div>
        </dl>
      </section>}
      {["dashboard","schedule"].includes(view) && <div className="round-grid schedule-cards">
        {data.weeks.map((week) => {
          const submissionStatus = week.submissionStatus==="Submissions Closed" ? "Closed" : week.submissionStatus==="Submissions Open"
            ? data.event?.status==="PAUSED" ? "Paused" : "Open" : "Upcoming";
          const publicationStatus = week.publicationState==="PUBLISHED" || (!data.scored && week.publishedAt) ? "Published" :
            week.publicationState==="APPROVED" ? "Approved" : week.publishedAt ? "Previous shortlist published · updated scores pending" : "Awaiting publication";
          return <section className="panel inset" key={week.week}>
            <div className="section-title"><h2>Week {week.week}</h2><Status value={submissionStatus} /></div>
            <dl className="detail-grid schedule-dates"><div><dt>Submissions open (IST)</dt><dd>{dateTime(week.opensAt)}</dd></div>
              <div><dt>Submissions close (IST)</dt><dd>{dateTime(week.closesAt)}</dd></div></dl>
            <dl className="detail-grid schedule-counts">
              <div><dt>Submitted</dt><dd>{week.total}</dd></div><div><dt>Reviewed</dt><dd>{week.completed ?? week.total-week.pending}</dd></div>
              <div><dt>Pending</dt><dd>{week.pending}</dd></div><div><dt>Shortlist limit</dt><dd>{week.limit}</dd></div>
            </dl>
            <dl className="detail-grid schedule-publication"><div><dt>Shortlist publication (IST)</dt><dd>{dateTime(week.publishAfter)}</dd></div>
              <div><dt>Publication status</dt><dd>{publicationStatus}</dd></div></dl>
            <Link className="text-link schedule-view-entries" href={data.competitionId ? `/competitions?records=${data.competitionId}&tab=submissions&round=${week.week}` :
              `/gallery?round=${week.week}`}>View entries</Link>
          </section>;
        })}
      </div>}
      {view === "ranking" && data.scored && activeWeek !== undefined && <>
        <div className="round-tabs" role="group" aria-label="Ranking week">{data.weeks.map(({ week }) =>
          <button type="button" key={week} className="button button--secondary" aria-pressed={activeWeek === week}
            onClick={() => setSelectedWeek(week)}>{data.revised ? "Round" : "Week"} {week}</button>)}
          {data.finalRound && <button type="button" className="button button--secondary" aria-pressed={activeWeek === "final"}
            onClick={() => setSelectedWeek("final")}>Final round</button>}
        </div>
        <ScoredShortlist key={activeWeek} week={activeWeek} revised={data.revised} />
      </>}
      {view === "schedule" && data.canEditSchedule && (editing || !data.event) && <form className="panel inset form-stack schedule-editor" noValidate onSubmit={saveSchedule}>
        <h2>Configure competition schedule</h2>
        <fieldset className="form-grid"><legend>Competition settings</legend>{scheduleFields.slice(0,2).map(([key, label]) => scheduleInput(key,label,data.event?.[key]))}
          {data.deadline && scheduleInput("accessUntil","Demo access deadline",data.deadline)}
          {scheduleInput("winnerCount","Number of final prizes",winnerLimit,true)}
        </fieldset>
        {data.scored && <p>Judges can review assigned entries after submissions close.</p>}
        {scheduleWeeks.map(({ week, opensAt, closesAt, publishAfter, limit }) => <fieldset className="form-grid" key={week}>
          <legend>Week {week}</legend>
          {scheduleInput(`opens-${week}`,"Submissions open",opensAt)}
          {scheduleInput(`closes-${week}`,"Submissions close",closesAt)}
          {scheduleInput(`publishes-${week}`,"Shortlist publication",publishAfter)}
          {scheduleInput(`limit-${week}`,"Shortlist limit",limit,true)}
        </fieldset>)}
        <fieldset className="form-grid"><legend>Final ranking and publication</legend>{scheduleFields.slice(2).map(([key, label]) =>
          scheduleInput(key,label,data.event?.[key]))}</fieldset>
        <fieldset className="form-grid"><legend>Prizes and sponsors</legend>
        <label>Approved prize or gift hamper details (one line per place)
          <textarea name="prizes" rows={3} aria-invalid={Boolean(action.fields.prizes)} defaultValue={data.event?.prizes.join("\n")} />
          {action.fields.prizes && <span className="field-error">{action.fields.prizes}</span>}</label>
        <label>Approved sponsors (JSON list of name, logo and optional link)
          <textarea name="sponsors" rows={3} aria-invalid={Boolean(action.fields.sponsors)} spellCheck={false} defaultValue={JSON.stringify(data.event?.sponsors ?? [])} />
          {action.fields.sponsors && <span className="field-error">{action.fields.sponsors}</span>}</label>
        </fieldset>
        <div className="form-actions">
          <button type="submit" className="button button--primary" disabled={action.busy || !scheduleWeeks.length}>{action.busy ? "Saving…" : "Save changes"}</button>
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
      {combined && <section className="panel table-panel"><div className="section-header"><h2>{data.revised ? "Final rankings and prizes" : "Combined ranking"}</h2></div>
        {winnerReviewMessage && <p role="status">{winnerReviewMessage}</p>}
        {draftNeedsReview && <p role="status">A saved assignment is no longer eligible. Save a new selection.
          {suggestedFinalist ? <> Next eligible finalist: {suggestedFinalist.name || suggestedFinalist.participantId} ({suggestedFinalist.entryIds[0]}).</> :
            " No eligible replacement is available in the published final shortlist. Review it in Rankings if republication is needed."}
        </p>}
        {(data.revised ? data.ranking : ranking).length ? <div className="table-scroll" role="region" aria-label="Final ranking" tabIndex={0}><table>
          <thead><tr><th>Rank</th><th>Registration ID</th><th>Participant name</th><th>Entry</th><th>Round</th><th>Kolam photo</th><th>Score</th>
            {Boolean(data.instagramProfiles?.length) && <th>Instagram verification</th>}<th>Prize status</th>{showAssignment && <th>Assign prize</th>}</tr></thead>
          <tbody>{(data.revised ? data.ranking : ranking).map((row) => row.entryIds.map((id) => {
            const published = data.published?.findIndex((entry) => entry.submissionId === id) ?? -1;
            const selected = assigned.indexOf(id);
            const savedPlace = eligibleAwardIds.has(id) ? current?.winners.findIndex((entry) => entry.submissionId === id) ?? -1 : -1;
            const eligibleRank = ranking.find(candidate=>candidate.entryIds.includes(id))?.rank;
            const assignment = names.flatMap((label,index) => eligibleRank !== undefined &&
              (data.event?.instagramRequired || ranking[index]?.rank === eligibleRank) ? [{ label,index }] : []);
            const instagram = data.instagramProfiles?.find(({publicId})=>publicId===row.participantId);
            const sameParticipant = assigned.some((entry) => entry !== id && row.entryIds.includes(entry));
            return <tr key={id}><th scope="row">{row.rank}</th><td>{row.participantId}</td><td>{row.name}</td>
              <td><Link className="text-link" href={`/gallery/${id}`}>{id}</Link></td><td>{data.revised ? "Final" : data.entryWeeks?.[id] ?? id.match(/-W(\d+)-/)?.[1] ?? "—"}</td>
              <td><div className="workflow-thumbnail"><PrivatePhoto id={id} kind="MAIN" /></div></td>
              <td>{formatJudgingScore(row.average)}</td>
              {Boolean(data.instagramProfiles?.length) && <td>{instagram && data.competitionId && <InstagramVerification
                profile={instagram} competitionId={data.competitionId} readOnly={!["ACTIVE","PAUSED"].includes(data.event?.status ?? "")}
                onSaved={message=>{setWinnerReviewMessage(message);refresh();}} />}</td>}
              <td><div className="winner-table-status">
                <Status value={published >= 0 ? "Published" : savedPlace >= 0 ? "Assigned" : "Not Assigned"} />
                {(published >= 0 || savedPlace >= 0) && <span>{prizePosition((published >= 0 ? published : savedPlace)+1)}</span>}
              </div></td>
              {showAssignment && <td className="winner-table-actions">{assignment.map(({ label,index }) =>
                <button type="button" key={label} className="button button--secondary"
                  disabled={action.busy || (selected >= 0 && selected !== index) || sameParticipant}
                  onClick={() => setDraft({ version, entries:Array.from({ length:slots },
                    (_,slot) => slot === index ? (selected === index ? "" : id) : assigned[slot] ?? "") })}>
                  {selected === index ? `Remove ${label}` : `Assign ${label}`}</button>)}</td>}</tr>;
          }))}</tbody>
        </table></div> : <p className="inset">{data.revised ? "Publish the final shortlist from Rankings to assign prizes." : "Publish all weekly shortlists to see the combined ranking."}</p>}
      </section>}
      {view === "ranking" && !data.scored && <section className="panel inset">
        <p>{data.pendingFinal} entries awaiting a finalized score</p>
        {data.ranking.length ? <ol>{data.ranking.map((row) => <li key={row.participantId}>
          {row.rank}. {row.participantId} · {row.entryIds.join(", ")} · {formatJudgingScore(row.average)}</li>)}</ol> : <p>No final scores yet.</p>}
      </section>}
      {view === "winners" && Boolean(data.published?.length) && <PublishedWinnerCertificates
        key={data.competitionId ?? "legacy"} competitionId={data.competitionId} published={data.published ?? []} />}
      {view === "winners" && current?.state !== "PUBLISHED" && <section className="panel inset">
        {!slots || ranking.length < slots || data.pendingFinal || data.scored && !data.canAssign ?
          <p>{data.weeks.some((week) => !week.publishedAt) ? `Awaiting shortlist publication for ${data.weeks.filter((week) => !week.publishedAt).map((week) => `Week ${week.week}`).join(", ")}.` :
            !data.canAssign && data.scored ? data.revised ? "Publish the final shortlist before assigning winners." : "Winner assignment opens during the configured final review window." : "No eligible final ranking is available."}</p> :
          <form className="form-stack" onSubmit={selectWinners} key={current?.version ?? 0}>
            {data.scored ? <><h2>Prize preview</h2><ol>{names.map((label,index) =>
              <li key={label}>{label} · {assigned[index] || "Awaiting assignment"}</li>)}</ol></> :
            names.map((label, index) => <label key={label}>{label}
              <select name="winner" required defaultValue={current?.winners[index]?.submissionId ??
                (data.scored && data.ranking.filter((row) => row.rank === data.ranking[index].rank).length === 1 ? data.ranking[index].entryIds[0] : "")}><option value="">Select entry</option>
                {data.ranking.filter((row) => row.rank === data.ranking[index].rank).flatMap((row) => row.entryIds).map((id) =>
                  <option value={id} key={id}>{id}{data.ranking.find((row) => row.entryIds.includes(id))?.name ? ` · ${data.ranking.find((row) => row.entryIds.includes(id))?.name}` : ""}</option>)}</select>
            </label>)}
            <label>Tie resolution (when required)<textarea name="resolution" maxLength={1000} defaultValue={current?.resolution} /></label>
            <button className="button button--primary" disabled={action.busy || data.scored && (assigned.filter(Boolean).length !== slots || draft?.version !== version)}>Save selection</button>
            {current?.state === "DRAFT" && current.winners.length === slots && <button type="button" className="button button--secondary" disabled={action.busy || draft?.version === version || draftNeedsReview}
              onClick={() => void action.act("/workflow/final", { action: "approve", version: current.version })}>Approve final winners</button>}
            {current?.state === "APPROVED" && <>
              <p>Approved prize order: {current.winners.map((winner) => winner.submissionId).join(" · ")}</p>
              {data.scored && !data.canPublishFinal && <p>Publication is restricted to the configured final announcement window.</p>}
              <button type="button" className="button button--secondary" disabled={action.busy || draft?.version === version || draftNeedsReview || data.scored && !data.canPublishFinal}
                onClick={() => setConfirmFinal(true)}>Confirm &amp; publish winners</button>
            </>}
          </form>}
      </section>}
    </>}
    {confirmFinal && current?.state === "APPROVED" && <Modal title="Publish final winners?" onClose={() => setConfirmFinal(false)}>
      <p>The approved prizes will appear on the website and the winners will be able to download certificates.</p>
      <form className="form-stack" onSubmit={(event) => {
        event.preventDefault();
        const consentedNames = new FormData(event.currentTarget).getAll("consentedName");
        void action.act("/workflow/final", { action: "publish", version: current.version,
          ...(data?.competitionId ? { consentedNames } : {}) }).then((saved) => { if (saved) setConfirmFinal(false); });
      }}>
        {data?.competitionId && <fieldset className="form-stack"><legend>Public winner names</legend>
          <p>Mark a winner only after verifying their consent to publish their name. Other results show the registration ID.</p>
          {current.winners.map((winner) => <label className="check-row" key={winner.participantId}>
            <input type="checkbox" name="consentedName" value={winner.participantId} disabled={action.busy} />
            {data.ranking.find(({ participantId }) => participantId === winner.participantId)?.name ?? winner.participantId} · {winner.submissionId}
          </label>)}
        </fieldset>}
        <button className="button button--primary" disabled={action.busy}>Confirm publication</button>
      </form>
      {action.error && <p className="field-error" role="alert">{action.error}</p>}
    </Modal>}
    {action.error && <p className="field-error" role="alert">{action.error}</p>}
    {action.success && <p role="status">{action.success}</p>}
  </>;
}
