"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { CompetitionRecords } from "../../../components/competition-records";
import { AdminError, adminRequest } from "../../../lib/api";
import { useRouter, useSearchParams } from "next/navigation";
import { useCompetitionSelection, useWorkspaceProfile } from "../../../components/shell";
import { PageHeading } from "../../../components/ui";
import { DataState, useAdminData } from "../../../components/live";
import { SponsorsPanel } from "./sponsors";
import { rioEventSchedule } from "../../../lib/rio-event-schedule";

type Summary = { id: string; name: string; status: string; startsAt: string; endsAt: string; revision: number; roundCount?:number; canActivate?:boolean; canReactivate?:boolean; pendingFinalPolicy?:boolean; completion?: { code:string; weeks?:number[] } };
type Action = "activate" | "pause" | "resume" | "deactivate" | "reactivate" | "complete" | "archive" | "delete";
const actionLabels: Record<Action,string> = {
  activate:"Activate",pause:"Pause",resume:"Resume",deactivate:"Deactivate Competition",reactivate:"Reactivate",complete:"Complete",archive:"Archive",delete:"Delete",
};
function lifecycleMessage(code?:string, weeks?:number[]) {
  switch (code) {
    case "WEEKLY_PUBLICATIONS_PENDING": return `Finish judging and publish the shortlist for ${weeks?.length ? "Week "+weeks.join(", ") : "each week with entries"}.`;
    case "FINAL_PUBLICATION_PENDING": return "Publish the final results on the Winners page before completing this competition.";
    case "COMPETITION_UPLOADS_PENDING": return "An upload is still being processed. Try again after it finishes.";
    case "FINAL_ENTRY_POLICY_REQUIRED": return "Confirm the final-round submission allowance before activating.";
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
  revised?: boolean; finalEntryPolicy?: "DAILY" | "ONCE" | "PENDING"; finalShortlistLimit?: number; finalShortlistAt?: string; finalShortlistSelectAt?: string; finalReviewOpensAt?: string;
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

function DraftForm({ draft, useEventSchedule, onSaved, onCancel }: { draft?: Draft; useEventSchedule: boolean; onSaved(): void; onCancel(): void }) {
  const defaults = useEventSchedule ? rioEventSchedule : undefined;
  const [revised, setRevised] = useState(draft?.revised ?? !draft);
  const [count, setCount] = useState(draft?.weeks.length ?? defaults?.weeks.length ?? 0);
  const [winnerCount, setWinnerCount] = useState(draft ? String(draft.winnerCount) : defaults ? String(defaults.winnerCount) : "");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [needsSignIn, setNeedsSignIn] = useState(false);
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
    setNeedsSignIn(false);
    const form = new FormData(event.currentTarget);
    const stamp = (name: string, previous?: string) => {
      const value = String(form.get(name) ?? "");
      return previous && value === ist(previous) ? previous : value ? value + "+05:30" : "";
    };
    try {
      await adminRequest(draft ? "/competitions/" + draft.id : "/competitions", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.get("name"), revision: draft?.revision, winnerCount: Number(winnerCount), giftHamper: form.get("giftHamper"), revised,
          ...(revised ? { finalEntryPolicy: form.get("finalEntryPolicy") ?? draft?.finalEntryPolicy,
            finalReviewOpensAt: stamp("finalReviewOpensAt",draft?.finalReviewOpensAt),
            finalShortlistAt: stamp("finalShortlistAt",draft?.finalShortlistAt),
            finalShortlistSelectAt: stamp("finalShortlistSelectAt",draft?.finalShortlistSelectAt),
            finalShortlistLimit: Number(form.get("finalShortlistLimit")) } : {}),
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
      setNeedsSignIn(known?.status === 401);
      setError(known?.status === 401 ? "Your admin session is no longer valid. Sign in again in a new tab, then return here and save. Your entries are still here." :
        known?.status === 403 ? "This session is not authorized to save competition settings." :
        known?.status === 413 ? "The draft is too large to save. Shorten the prize or hamper details and try again." :
        known?.status === 429 ? "Too many requests. Wait a moment before saving again." :
        known?.code === "COMPETITION_CHANGED" ? "This draft was updated elsewhere. Reopen it to load the latest changes." :
        known?.code === "SCHEDULE_LOCKED" ? "The current competition workflow or published schedule is locked." :
        known?.code === "COMPETITION_READ_ONLY" ? "This competition is no longer an editable draft." :
        known?.fields ? "Check the highlighted fields." : "Could not save the competition draft. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return <form className="panel inset form-stack schedule-editor" noValidate onSubmit={save}>
    <h2>{draft ? "Edit competition settings" : "New competition draft"}</h2>
    <fieldset><legend>Competition settings</legend>
      {input("name", "Competition name", "text", draft?.name ?? defaults?.name)}
      <label>Workflow
        <select value={revised ? "revised" : "legacy"} disabled={Boolean(draft && draft.status !== "DRAFT")}
          onChange={(event) => setRevised(event.currentTarget.value === "revised")}>
          <option value="revised">Daily submissions and exclusive final</option>
          <option value="legacy">Weekly submissions and legacy final review</option>
        </select>
      </label>
      <label>Number of general rounds
        <select value={count} disabled={draft !== undefined && draft.status!=="DRAFT"} onChange={(event) => setCount(Number(event.currentTarget.value))}
          aria-invalid={Boolean(fields.weeks)} aria-describedby={fields.weeks ? "draft-error-weeks" : undefined}>
          <option value={0} disabled>Select the number of rounds</option>
          {Array.from({ length: 52 }, (_, index) => <option key={index} value={index+1}>{index+1}</option>)}
        </select>
        {fields.weeks && <span id="draft-error-weeks" className="field-error">{fields.weeks}</span>}
      </label>
      {scheduleFields.slice(0,2).map(([key,label]) => input(key,label,"datetime-local",draft?.[key] ?? defaults?.[key]))}
    </fieldset>
    {Array.from({ length: count }, (_, index) => {
      const week = index+1;
      return <fieldset key={week}><legend>{revised ? "General round" : "Week"} {week}</legend>
        {roundFields.map(([key,prefix,label]) => input(prefix+"-"+week,label,"datetime-local",draft?.weeks[index]?.[key] ?? defaults?.weeks[index]?.[key]))}
        {input("limit-"+week,"Shortlist limit","number",draft?.weeks[index]?.limit ?? defaults?.weeks[index]?.limit)}
      </fieldset>;
    })}
    <fieldset><legend>{revised ? "Exclusive final round and results" : "Final awards"}</legend>
      {scheduleFields.slice(2).map(([key,label]) => input(key,revised && key === "finalOpensAt" ? "Final submissions open" :
        revised && key === "finalClosesAt" ? "Final submissions close" : label,"datetime-local",draft?.[key] ?? defaults?.[key]))}
      {revised && <>
        <p>Only participants in a published general-round shortlist can submit in the final round.</p>
        <label>Final-round submission allowance
          <select name="finalEntryPolicy" defaultValue={draft?.finalEntryPolicy ?? defaults?.finalEntryPolicy ?? "PENDING"}
            disabled={Boolean(draft && draft.status !== "DRAFT")}>
            <option value="PENDING">Pending confirmation</option>
            <option value="DAILY">One entry per IST calendar day</option>
            <option value="ONCE">One entry for the entire final round</option>
          </select>
        </label>
        {input("finalReviewOpensAt","Final judging opens","datetime-local",draft?.finalReviewOpensAt ?? defaults?.finalReviewOpensAt)}
        {input("finalShortlistSelectAt","Final shortlist selection opens","datetime-local",draft?.finalShortlistSelectAt ?? defaults?.finalShortlistSelectAt)}
        {input("finalShortlistAt","Final shortlist publication opens","datetime-local",draft?.finalShortlistAt ?? defaults?.finalShortlistAt)}
        {input("finalShortlistLimit","Final shortlist count","number",draft?.finalShortlistLimit ?? defaults?.finalShortlistLimit ?? 10)}
      </>}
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
      const existing = (draft ? draft.prizes : defaults?.prizes)?.find((prize) => prize.position === position);
      const visibleName = "prize-visible-"+position;
      return <fieldset key={position}><legend>Prize {position} (optional)</legend>
        <p className="muted">Use Cash: 5000 for an INR cash award, Voucher: for a voucher, or describe the reward in words.</p>
        {input("prize-title-"+position,"Prize title","text",existing?.title ?? "")}
        {input("prize-details-"+position,"Prize details or value","text",existing?.details ?? "")}
        <label className="check-row"><input name={visibleName} type="checkbox" defaultChecked={existing?.visible}
          aria-invalid={Boolean(fields[visibleName])} />Show with competition prize details</label>
        {fields[visibleName] && <span className="field-error">{fields[visibleName]}</span>}
      </fieldset>;
    })}
    {error && <p className="field-error" role="alert">{error}</p>}
    {needsSignIn && <a className="button button--secondary" href="/login" target="_blank" rel="noopener noreferrer">Sign in again (opens in a new tab)</a>}
    <div className="form-actions">
      <button type="submit" className="button button--primary" disabled={busy}>{busy ? "Saving…" : draft && draft.status!=="DRAFT" ? "Save settings" : "Save draft"}</button>
      <button type="button" className="button button--secondary" onClick={onCancel} disabled={busy}>Cancel</button>
    </div>
  </form>;
}

export default function CompetitionsPage() {
  const profile = useWorkspaceProfile();
  const viewed = useCompetitionSelection();
  const router = useRouter();
  const allowed = profile?.role === "ADMIN" && profile.clientWorkflow;
  const params = useSearchParams();
  const [manualSelection, setSelection] = useState<string | null>(null);
  const selection = manualSelection ?? params.get("editSchedule");
  const historyId = params.get("records");
  function closeEditor() {
    setSelection(null);
    if (params.has("editSchedule")) router.replace("/competitions");
  }
  const [sponsors,setSponsors] = useState<Summary | null>(null);
  const [lifecycle,setLifecycle] = useState<{ competition:Summary; action:Action }>();
  const [lifecycleError,setLifecycleError] = useState("");
  const [saving,setSaving] = useState(false);
  const [success, setSuccess] = useState(false);
  const { data, error, refresh } = useAdminData<{ rows: Summary[]; operations?:boolean }>(allowed ? "/competitions" : null);
  const history = data?.rows.find((item) => item.id===historyId && item.status!=="DRAFT");
  const newDraft = selection === "new" || selection === "rio-event";
  const detail = useAdminData<Draft>(allowed && selection && !newDraft ? "/competitions/" + selection : null);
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
    {!historyId && <PageHeading title="Competitions">Manage competition settings, schedules and past records.</PageHeading>}
    {success && <p role="status">Competition settings saved.</p>}
    {lifecycle && <form className="panel inset form-stack" onSubmit={transition}>
      <h2>{actionLabels[lifecycle.action]} {lifecycle.competition.name}?</h2>
      {lifecycle.action==="activate" && <><label>Initial judge for all rounds
        <select name="judgeId" required defaultValue=""><option value="" disabled>Select an active judge</option>
          {judges.data?.rows.filter((judge) => judge.active).map((judge) => <option key={judge.id} value={judge.id}>{judge.name}</option>)}
        </select></label>
        <label className="check-row"><input type="checkbox" name="replaceLegacy" />Confirm replacing the previous competition if its schedule is still running</label>
        <p>Switching preserves the previous competition’s dates, entries and results.</p></>}
      {(lifecycle.action === "delete" || lifecycle.action === "deactivate") && <>
        <p>{lifecycle.action === "deactivate" ? "This hides the competition from the public website and closes submissions. Staff can still view its records." :
          "This hides the competition from management. Its records and certificate entitlements are retained."}</p>
        <label>Type the exact competition name to confirm<input name="confirmName" required autoComplete="off" /></label></>}
      {lifecycle.action === "pause" && <p>The event stays visible on the website while new entries are paused.</p>}
      {lifecycle.action === "reactivate" && <p>This makes the competition visible again. Entries follow its existing schedule.</p>}
      {lifecycleError && <p className="field-error" role="alert">{lifecycleError}</p>}
      <div className="form-actions"><button type="submit" className="button button--primary" disabled={saving}>Confirm {actionLabels[lifecycle.action].toLowerCase()}</button>
        <button type="button" className="button button--secondary" onClick={() => setLifecycle(undefined)} disabled={saving}>Cancel</button></div>
    </form>}
    {history ? <CompetitionRecords id={history.id} name={history.name} key={history.id} /> :
    historyId ? <DataState error={error ?? (data ? 404 : undefined)} retry={refresh} /> :
    sponsors ? <SponsorsPanel id={sponsors.id} name={sponsors.name} onClose={() => setSponsors(null)} /> :
    selection ? newDraft || detail.data?.id === selection ?
      <DraftForm key={selection} draft={newDraft ? undefined : detail.data} useEventSchedule={selection === "rio-event"}
        onCancel={closeEditor} onSaved={() => { closeEditor(); setSuccess(true); refresh(); viewed?.refresh(); }} /> :
      <DataState error={detail.error} retry={detail.refresh} /> :
      <section className="panel inset">
        <div className="section-header"><h2>Current and previous competitions</h2>
          <div className="form-actions">
            <button type="button" className="button button--secondary" onClick={() => { setSuccess(false); setSelection("rio-event"); }}>Use RIO 2026 schedule</button>
            <button type="button" className="button button--primary" onClick={() => { setSuccess(false); setSelection("new"); }}>New competition</button>
          </div>
        </div>
        {!data ? <DataState error={error} retry={refresh} /> : data.rows.length === 0 ? <p>No competitions configured.</p> :
          <ul className="competition-list">{data.rows.map((competition) => {
            const { id, name, status, startsAt, endsAt, canActivate, completion } = competition;
            const edit = ["DRAFT","ACTIVE","PAUSED"].includes(status);
            const manage = ["ACTIVE","PAUSED"].includes(status);
            const actions: Action[] = status==="DRAFT" ? [...(canActivate ? ["activate" as const] : []),"delete"] :
              status==="ACTIVE" ? ["pause","deactivate"] : status==="PAUSED" ? ["resume","deactivate","delete"] :
              status==="DEACTIVATED" ? [
                ...(competition.canReactivate ? ["reactivate" as const] : !completion ? ["complete" as const] : []),"delete",
              ] :
              status==="ENDED" ? [...(!completion ? ["complete" as const] : []),"deactivate","delete"] :
              status==="COMPLETED" ? ["archive","delete"] : ["delete"];
            return <li className="competition-card" key={id}>
              <div><h3>{name}</h3>
                <p>{status[0]+status.slice(1).toLowerCase()}{competition.roundCount ? ` · ${competition.roundCount} weeks` : ""}</p>
                <p className="muted">{ist(startsAt).replace("T"," ")} – {ist(endsAt).replace("T"," ")} IST</p>
                {completion && <p>{lifecycleMessage(completion.code,completion.weeks)}</p>}
                {status==="DRAFT" && canActivate===false && <p>{lifecycleMessage(competition.pendingFinalPolicy ? "FINAL_ENTRY_POLICY_REQUIRED" : "DRAFT_SCHEDULE_EXPIRED")}</p>}
              </div>
              <div className="form-actions">
                {edit && (status==="DRAFT" || data.operations) && <button type="button" className="button button--secondary"
                  onClick={() => { setSuccess(false);setSelection(id); }}>{status==="DRAFT" ? "Edit draft" : "Edit schedule"}</button>}
                {manage && <button type="button" className="button button--secondary"
                  onClick={() => { viewed?.select(id);router.push("/dashboard"); }}>Open workspace</button>}
                {data.operations && ["DRAFT","ACTIVE"].includes(status) && <button type="button" className="button button--secondary"
                  onClick={() => setSponsors(competition)}>Sponsors &amp; prizes</button>}
                {status!=="DRAFT" && <Link className="button button--secondary" href={`/competitions?records=${id}`}
                  onClick={() => { viewed?.select(id);setSuccess(false); }}>View records</Link>}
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
