"use client";

import { useState, type FormEvent } from "react";
import { AdminError, adminRequest, entryReference, type Entry, type Person, type Round } from "../../../lib/api";
import { useRouter } from "next/navigation";
import { useCompetitionSelection, useWorkspaceProfile } from "../../../components/shell";
import { PageHeading } from "../../../components/ui";
import { DataState, useAdminData } from "../../../components/live";
import { SponsorsPanel } from "./sponsors";

type Summary = { id: string; name: string; status: string; startsAt: string; endsAt: string; revision: number; roundCount?:number; canActivate?:boolean; completion?: { code:string; weeks?:number[] } };
type Action = "activate" | "pause" | "resume" | "complete" | "archive" | "delete";
const actionLabels: Record<Action,string> = {
  activate:"Activate",pause:"Deactivate",resume:"Resume",complete:"Complete",archive:"Archive",delete:"Delete",
};
function lifecycleMessage(code?:string, weeks?:number[]) {
  switch (code) {
    case "WEEKLY_PUBLICATIONS_PENDING": return `Finish judging and publish the shortlist for ${weeks?.length ? "Week "+weeks.join(", ") : "each week with entries"}.`;
    case "FINAL_PUBLICATION_PENDING": return "Publish the final results on the Winners page before completing this competition.";
    case "COMPETITION_UPLOADS_PENDING": return "An upload is still being processed. Try again after it finishes.";
    case "DRAFT_SCHEDULE_EXPIRED": return "Edit the draft to add a future submission window before activation.";
    case "COMPETITION_ENDED": return "The competition has ended. Use Complete or Delete.";
    case "COMPETITION_STILL_RUNNING": return "Wait until the competition ends before completing it.";
    case "ACTIVE_COMPETITION_DELETE": return "Deactivate or end the active competition before deleting it.";
    case "COMPETITION_NAME_MISMATCH": return "Type the competition name exactly as shown.";
    case "JUDGE_REQUIRED": return "Select an active judge.";
    case "COMPETITION_CHANGED": return "This competition changed. Refresh the list and try again.";
    case "ACTIVE_COMPETITION_EXISTS": return "Finish or remove the current competition and wait for uploads to finish before activating another.";
    default: return "This action is unavailable for the current competition status.";
  }
}
type Week = { week: number; opensAt: string; closesAt: string; publishAfter: string; limit: number };
type Draft = Summary & {
  finalOpensAt: string; finalClosesAt: string; resultsAt: string; winnerCount: number; weeks: Week[]; revision: number;
  giftHamper?: string | null; prizes?: { position: number; title: string | null; details: string | null; visible: boolean }[];
};
const scheduleFields = [
  ["startsAt", "Competition starts"], ["endsAt", "Competition ends"],
  ["finalOpensAt", "Final award review opens"], ["finalClosesAt", "Final award review ends"],
  ["resultsAt", "Final announcement opens"],
] as const;
const roundFields = [
  ["opensAt", "opens", "Submissions open"], ["closesAt", "closes", "Submissions close"],
  ["publishAfter", "publishes", "Shortlist publication opens"],
] as const;
const ist = (value: string) => new Date(Date.parse(value) + 330 * 60_000).toISOString().slice(0,16);

function DraftForm({ draft, onSaved, onCancel }: { draft?: Draft; onSaved(): void; onCancel(): void }) {
  const [count, setCount] = useState(draft?.weeks.length ?? 0);
  const [winnerCount, setWinnerCount] = useState(draft ? String(draft.winnerCount) : "");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const prizeCount = /^[1-9]\d?$/.test(winnerCount) && Number(winnerCount) <= 20 ? Number(winnerCount) : 0;

  function input(name: string, label: string, type: string, value?: string | number) {
    const id = "draft-error-" + name;
    return <label key={name}>{label}{type === "datetime-local" ? " (IST)" : ""}
      <input name={name} type={type} required defaultValue={type === "datetime-local" && value ? ist(String(value)) : value}
        aria-invalid={Boolean(fields[name])} aria-describedby={fields[name] ? id : undefined} />
      {fields[name] && <span id={id} className="field-error">{fields[name]}</span>}
    </label>;
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setFields({});
    const form = new FormData(event.currentTarget);
    const stamp = (name: string, previous?: string) => {
      const value = String(form.get(name) ?? "");
      return previous && value === ist(previous) ? previous : value ? value + "+05:30" : "";
    };
    try {
      await adminRequest(draft ? "/competitions/" + draft.id : "/competitions", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.get("name"), revision: draft?.revision, winnerCount: Number(winnerCount), giftHamper: form.get("giftHamper"),
          prizes: Array.from({ length: prizeCount }, (_, index) => {
            const position = index+1;
            return { position, title: form.get("prize-title-"+position), details: form.get("prize-details-"+position),
              visible: form.has("prize-visible-"+position) };
          }),
          ...Object.fromEntries(scheduleFields.map(([key]) => [key, stamp(key, draft?.[key])])),
          weeks: Array.from({ length: count }, (_, index) => {
            const week = index+1;
            const previous = draft?.weeks[index];
            return { week, limit: Number(form.get("limit-"+week)),
              ...Object.fromEntries(roundFields.map(([key, prefix]) => [key, stamp(prefix+"-"+week, previous?.[key])])) };
          }),
        }),
      });
      onSaved();
    } catch (failure) {
      const known = failure instanceof AdminError ? failure : undefined;
      setFields(known?.fields ?? {});
      setError(known?.code === "COMPETITION_CHANGED" ? "This draft was updated elsewhere. Reopen it to load the latest changes." :
        known?.code === "COMPETITION_READ_ONLY" ? "This competition is no longer an editable draft." :
        known?.fields ? "Check the highlighted schedule fields." : "Could not save the competition draft. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return <form className="panel inset form-stack schedule-editor" noValidate onSubmit={save}>
    <h2>{draft ? "Edit competition settings" : "New competition draft"}</h2>
    <fieldset><legend>Competition settings</legend>
      {input("name", "Competition name", "text", draft?.name)}
      <label>Number of rounds
        <select value={count} disabled={draft?.status==="ACTIVE"} onChange={(event) => setCount(Number(event.currentTarget.value))}
          aria-invalid={Boolean(fields.weeks)} aria-describedby={fields.weeks ? "draft-error-weeks" : undefined}>
          <option value={0} disabled>Select the number of rounds</option>
          {Array.from({ length: 52 }, (_, index) => <option key={index} value={index+1}>{index+1}</option>)}
        </select>
        {fields.weeks && <span id="draft-error-weeks" className="field-error">{fields.weeks}</span>}
      </label>
      {scheduleFields.slice(0,2).map(([key,label]) => input(key,label,"datetime-local",draft?.[key]))}
    </fieldset>
    {Array.from({ length: count }, (_, index) => {
      const week = index+1;
      return <fieldset key={week}><legend>Week {week}</legend>
        {roundFields.map(([key,prefix,label]) => input(prefix+"-"+week,label,"datetime-local",draft?.weeks[index]?.[key]))}
        {input("limit-"+week,"Shortlist limit","number",draft?.weeks[index]?.limit)}
      </fieldset>;
    })}
    <fieldset><legend>Final awards</legend>
      {scheduleFields.slice(2).map(([key,label]) => input(key,label,"datetime-local",draft?.[key]))}
      <label>Number of final prizes
        <input name="winnerCount" type="number" min="1" max="20" value={winnerCount}
          onChange={(event) => setWinnerCount(event.currentTarget.value)} aria-invalid={Boolean(fields.winnerCount)}
          aria-describedby={fields.winnerCount ? "draft-winner-count-error" : undefined} />
        {fields.winnerCount && <span id="draft-winner-count-error" className="field-error">{fields.winnerCount}</span>}
      </label>
    </fieldset>
    <fieldset><legend>Shortlisted participant gift hamper</legend>
      <label>Gift hamper details (optional)
        <textarea name="giftHamper" rows={2} defaultValue={draft?.giftHamper ?? ""} aria-invalid={Boolean(fields.giftHamper)}
          aria-describedby={fields.giftHamper ? "draft-hamper-error" : undefined} />
        {fields.giftHamper && <span id="draft-hamper-error" className="field-error">{fields.giftHamper}</span>}
      </label>
    </fieldset>
    {Array.from({ length: prizeCount }, (_, index) => {
      const position = index+1;
      const existing = draft?.prizes?.find((prize) => prize.position === position);
      const visibleName = "prize-visible-"+position;
      return <fieldset key={position}><legend>Prize {position} (optional)</legend>
        {input("prize-title-"+position,"Prize title","text",existing?.title ?? "")}
        {input("prize-details-"+position,"Prize details or value","text",existing?.details ?? "")}
        <label className="check-row"><input name={visibleName} type="checkbox" defaultChecked={existing?.visible}
          aria-invalid={Boolean(fields[visibleName])} />Show with competition prize details</label>
        {fields[visibleName] && <span className="field-error">{fields[visibleName]}</span>}
      </fieldset>;
    })}
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="form-actions">
      <button type="submit" className="button button--primary" disabled={busy}>{busy ? "Saving…" : draft?.status==="ACTIVE" ? "Save settings" : "Save draft"}</button>
      <button type="button" className="button button--secondary" onClick={onCancel} disabled={busy}>Cancel</button>
    </div>
  </form>;
}

export default function CompetitionsPage() {
  const profile = useWorkspaceProfile();
  const viewed = useCompetitionSelection();
  const router = useRouter();
  const allowed = profile?.role === "ADMIN" && profile.clientWorkflow;
  const [selection, setSelection] = useState<string | null>(null);
  const [history, setHistory] = useState<Summary | null>(null);
  const [sponsors,setSponsors] = useState<Summary | null>(null);
  const [lifecycle,setLifecycle] = useState<{ competition:Summary; action:Action }>();
  const [lifecycleError,setLifecycleError] = useState("");
  const [saving,setSaving] = useState(false);
  const [success, setSuccess] = useState(false);
  const { data, error, refresh } = useAdminData<{ rows: Summary[]; operations?:boolean }>(allowed ? "/competitions" : null);
  const detail = useAdminData<Draft>(allowed && selection && selection !== "new" ? "/competitions/" + selection : null);
  const judges = useAdminData<{ rows:{ id:string;name:string;active:boolean }[] }>(lifecycle?.action==="activate" ? "/judges" : null);
  if (!allowed) return <PageHeading title="Competitions">Competition drafts are unavailable.</PageHeading>;
  async function transition(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!lifecycle || saving) return;
    const form = new FormData(event.currentTarget);
    setSaving(true);setLifecycleError("");
    try {
      await adminRequest("/competitions/"+lifecycle.competition.id+"/lifecycle",{ method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({ action:lifecycle.action,revision:lifecycle.competition.revision,judgeId:form.get("judgeId"),replaceLegacy:form.has("replaceLegacy"),confirmName:form.get("confirmName") }) });
      setLifecycle(undefined);refresh();viewed?.refresh();
    } catch (error) {
      setLifecycleError(error instanceof AdminError && error.status < 500
        ? lifecycleMessage(error.code,lifecycle.competition.completion?.weeks)
        : "Could not update the competition. Refresh and try again.");
    } finally { setSaving(false); }
  }
  return <>
    <PageHeading title="Competitions">Manage competition settings, schedules and past records.</PageHeading>
    {success && <p role="status">Competition settings saved.</p>}
    {lifecycle && <form className="panel inset form-stack" onSubmit={transition}>
      <h2>{actionLabels[lifecycle.action]} {lifecycle.competition.name}?</h2>
      {lifecycle.action==="activate" && <><label>Initial judge for all rounds
        <select name="judgeId" required defaultValue=""><option value="" disabled>Select an active judge</option>
          {judges.data?.rows.filter((judge) => judge.active).map((judge) => <option key={judge.id} value={judge.id}>{judge.name}</option>)}
        </select></label>
        <label className="check-row"><input type="checkbox" name="replaceLegacy" />Confirm replacing the previous competition if its schedule is still running</label>
        <p>Switching preserves the previous competition’s dates, entries and results.</p></>}
      {lifecycle.action === "delete" && <><p>This hides the competition from management. Its records and certificate entitlements are retained.</p>
        <label>Type the exact competition name to confirm<input name="confirmName" required autoComplete="off" /></label></>}
      {lifecycle.action === "pause" && <p>New entries will close until you resume this competition.</p>}
      {lifecycleError && <p className="field-error" role="alert">{lifecycleError}</p>}
      <div className="form-actions"><button type="submit" className="button button--primary" disabled={saving}>Confirm {actionLabels[lifecycle.action].toLowerCase()}</button>
        <button type="button" className="button button--secondary" onClick={() => setLifecycle(undefined)} disabled={saving}>Cancel</button></div>
    </form>}
    {sponsors ? <SponsorsPanel id={sponsors.id} name={sponsors.name} onClose={() => setSponsors(null)} /> :
    history ? <CompetitionHistory key={history.id} competition={history} onBack={() => setHistory(null)} /> :
    selection ? selection === "new" || detail.data?.id === selection ?
      <DraftForm key={selection} draft={selection === "new" ? undefined : detail.data}
        onCancel={() => setSelection(null)} onSaved={() => { setSelection(null); setSuccess(true); refresh(); viewed?.refresh(); }} /> :
      <DataState error={detail.error} retry={detail.refresh} /> :
      <section className="panel inset">
        <div className="section-header"><h2>Current and previous competitions</h2>
          <button type="button" className="button button--primary" onClick={() => { setSuccess(false); setSelection("new"); }}>New competition</button>
        </div>
        {!data ? <DataState error={error} retry={refresh} /> : data.rows.length === 0 ? <p>No competitions configured.</p> :
          <ul className="competition-list">{data.rows.map((competition) => {
            const { id, name, status, startsAt, endsAt, canActivate, completion } = competition;
            const edit = ["DRAFT","ACTIVE","PAUSED"].includes(status);
            const manage = ["ACTIVE","PAUSED"].includes(status);
            const actions: Action[] = status==="DRAFT" ? [...(canActivate ? ["activate" as const] : []),"delete"] :
              status==="ACTIVE" ? ["pause"] : status==="PAUSED" ? ["resume","delete"] :
              status==="ENDED" ? [...(!completion ? ["complete" as const] : []),"delete"] :
              status==="COMPLETED" ? ["archive","delete"] : ["delete"];
            return <li className="competition-card" key={id}>
              <div><h3>{name}</h3>
                <p>{status[0]+status.slice(1).toLowerCase()}{competition.roundCount ? ` · ${competition.roundCount} weeks` : ""}</p>
                <p className="muted">{ist(startsAt).replace("T"," ")} – {ist(endsAt).replace("T"," ")} IST</p>
                {completion && <p>{lifecycleMessage(completion.code,completion.weeks)}</p>}
                {status==="DRAFT" && canActivate===false && <p>{lifecycleMessage("DRAFT_SCHEDULE_EXPIRED")}</p>}
              </div>
              <div className="form-actions">
                {edit && (status==="DRAFT" || data.operations) && <button type="button" className="button button--secondary"
                  onClick={() => { setSuccess(false);setSelection(id); }}>{status==="DRAFT" ? "Edit draft" : "Edit schedule"}</button>}
                {manage && <button type="button" className="button button--secondary"
                  onClick={() => { viewed?.select(id);router.push("/dashboard"); }}>Manage</button>}
                {data.operations && ["DRAFT","ACTIVE"].includes(status) && <button type="button" className="button button--secondary"
                  onClick={() => setSponsors(competition)}>Sponsors &amp; prizes</button>}
                {!edit && <button type="button" className="button button--secondary"
                  onClick={() => { setSuccess(false);setHistory(competition); }}>View records</button>}
              </div>
              {data.operations && id!=="legacy" && <div className="form-actions">
                {actions.map((action) => <button key={action} type="button" className="button button--secondary"
                  onClick={() => { setLifecycleError("");setLifecycle({ competition,action }); }}>{actionLabels[action]}</button>)}
              </div>}
            </li>;
          })}</ul>}
      </section>}
  </>;
}

function CompetitionHistory({ competition, onBack }: { competition: Summary; onBack(): void }) {
  const root = "/competitions/" + competition.id + "/history";
  const [section, setSection] = useState<"participants" | "submissions" | "rankings" | "awards">("participants");
  const [page, setPage] = useState(1);
  const [week, setWeek] = useState<number>();
  const people = useAdminData<{ rows: Person[]; total: number }>(section === "participants" ? root+"/participants?page="+page : null);
  const entries = useAdminData<{ rows: Entry[]; total: number }>(section === "submissions" ? root+"/submissions?page="+page : null);
  const rounds = useAdminData<{ rows: Round[] }>(section === "rankings" ? root+"/rounds" : null);
  const currentWeek = week ?? rounds.data?.rows[0]?.number;
  const ranking = useAdminData<{ rows: { participantId: string; name: string; submissionId: string; status: string; value?: { sum: number } }[];
    published: { entries: { submissionId: string }[] } | null }>(section === "rankings" && currentWeek ? root+"/rankings/"+currentWeek : null);
  const awards = useAdminData<{ rows: { version: number; position: number; participantId: string; prizeTitle?: string }[] }>(section === "awards" ? root+"/awards" : null);
  const tabs = { participants:"Participants", submissions:"Submissions", rankings:"Weekly rankings", awards:"Published prizes" } as const;
  const records = section === "participants" ? people.data?.total : entries.data?.total;
  return <section className="panel inset">
    <div className="section-header"><h2>{competition.name}</h2>
      <button type="button" className="button button--secondary" onClick={onBack}>Back to competitions</button>
    </div>
    <div className="round-tabs" role="group" aria-label="Competition history">
      {(Object.keys(tabs) as (keyof typeof tabs)[]).map((tab) => <button key={tab} type="button"
        className="button button--secondary" aria-pressed={section === tab} onClick={() => { setPage(1); setSection(tab); }}>{tabs[tab]}</button>)}
    </div>
    {section === "participants" && (!people.data ? <DataState error={people.error} retry={people.refresh} /> :
      <ul className="detail-list">{people.data.rows.map((row) => <li key={row.publicId}><strong>{row.publicId}</strong> · {row.name}</li>)}</ul>)}
    {section === "submissions" && (!entries.data ? <DataState error={entries.error} retry={entries.refresh} /> :
      <ul className="detail-list">{entries.data.rows.map((row) => {
        const reference = entryReference(row);
        return <li key={reference}><strong>{reference}</strong> · {row.participant.name}
          {row.images.map(({ kind }) => <p key={kind}><a className="text-link" target="_blank" rel="noreferrer"
            href={`/api/admin${root}/submissions/${encodeURIComponent(reference)}/images/${kind}`}>
            {kind === "MAIN" ? "View Kolam photo" : "View verification photo"}</a></p>)}</li>;
      })}</ul>)}
    {section === "rankings" && (!rounds.data ? <DataState error={rounds.error} retry={rounds.refresh} /> : <>
      <div className="form-stack"><label>Round
        <select value={currentWeek ?? ""} onChange={(event) => setWeek(Number(event.currentTarget.value))}>
          {rounds.data.rows.map(({ number }) => <option key={number} value={number}>Week {number}</option>)}
        </select></label></div>
      {currentWeek && (!ranking.data ? <DataState error={ranking.error} retry={ranking.refresh} /> :
        <ul className="detail-list">{ranking.data.rows.map((row) => <li key={row.submissionId}>
          <strong>{row.participantId}</strong> · {row.name} · {row.submissionId} · {row.value ? `${row.value.sum/1000} / 10` : row.status}
          {ranking.data?.published?.entries.some((entry) => entry.submissionId === row.submissionId) && " · Shortlisted"}
        </li>)}</ul>)}
    </>)}
    {section === "awards" && (!awards.data ? <DataState error={awards.error} retry={awards.refresh} /> :
      <ul className="detail-list">{awards.data.rows.map(({ version, position, participantId, prizeTitle }) =>
        <li key={`${version}-${position}`}>Position {position} · {participantId}{prizeTitle && ` · ${prizeTitle}`} · Publication {version}
          {competition.id!=="legacy" && version===awards.data?.rows[0]?.version &&
            <p><a className="text-link" href={`/api/admin${root}/workflow/final/certificate/${position}`}>Download certificate</a></p>}
        </li>)}</ul>)}
    {(section === "participants" || section === "submissions") && records !== undefined &&
      (records === 0 ? <p>No records in this competition.</p> : records > 12 && <div className="form-actions">
        <button type="button" className="button button--secondary" disabled={page === 1} onClick={() => setPage(page-1)}>Previous page</button>
        <button type="button" className="button button--secondary" disabled={page*12 >= records} onClick={() => setPage(page+1)}>Next page</button>
      </div>)}
  </section>;
}
