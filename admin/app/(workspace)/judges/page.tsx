"use client";

import { Eye, EyeOff } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { DataState, RoundTabs, useAdminData } from "../../../components/live";
import { Modal, PageHeading } from "../../../components/ui";
import { useWorkspaceProfile } from "../../../components/shell";
import { AdminError, adminRequest, type Round } from "../../../lib/api";
import { judgingScale } from "../../../lib/judging-scale";

type Judge = { id: string; name: string; email: string; active: boolean };
type Week = { competitionId?:string; scale?:string; locked:boolean; judgeIds:string[];
  missingJudges?: { id:string; name:string; active:boolean; missing:number; canReplace:boolean }[];
  assignmentHistory?: { previousJudge:string;replacementJudge:string;reason:string;assignedAt:string }[] };

async function post(path: string, payload: object) {
  const { competitionId } = payload as { competitionId?:string };
  return adminRequest(path, { method:"POST",headers:{ "Content-Type":"application/json",...(competitionId ? { "X-RIO-Competition":competitionId } : {}) },
    body:JSON.stringify(payload) });
}

function JudgePasswordField({ label, name }: { label: string; name: "password" | "confirmPassword" }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return <div className="judge-password-field">
    <label htmlFor={id}>{label}</label>
    <div className="field-icon">
      <input id={id} name={name} type={visible ? "text" : "password"} minLength={14} maxLength={256} required autoComplete="new-password" />
      <button type="button" className="icon-button" aria-controls={id} aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}
        onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={17} aria-hidden /> : <Eye size={17} aria-hidden />}</button>
    </div>
  </div>;
}

export default function Judges() {
  const oneJudge = useWorkspaceProfile()?.clientWorkflow === true;
  const judges = useAdminData<{ rows: Judge[] }>("/judges");
  const rounds = useAdminData<{ rows: Round[]; currentRound: number | null }>("/rounds");
  const [selected, setSelected] = useState<number>();
  const week = selected ?? rounds.data?.currentRound ?? rounds.data?.rows[0]?.number;
  const assignment = useAdminData<Week>(week ? `/judging/weeks/${week}` : null);
  const [reset, setReset] = useState<Judge>();
  const [passwordFieldsVersion, setPasswordFieldsVersion] = useState(0);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function action(work: () => Promise<unknown>, onSuccess: () => void, success: string) {
    if (pending) return;
    setPending(true); setMessage(""); setError("");
    try { await work(); onSuccess(); setMessage(success); }
    catch (failure) {
      const status = failure instanceof AdminError ? failure.status : 503;
      const code = failure instanceof AdminError ? failure.code : undefined;
      const rosterErrors: Record<string, string> = {
        ROSTER_LOCKED: "Scoring has started. Use the audited replacement action if the assigned judge is eligible for replacement.",
        REASSIGNMENT_FINALIZED: "The assigned judge has finalized scores. Those scores and their ownership are protected.",
        RESULT_PUBLISHED: "This round already has published results. Its judge assignment is protected.",
        REASSIGNMENT_STATUS_CHANGED: "Refresh the roster. A locked round requires an inactive outgoing judge and an active replacement.",
      };
      setError((code && rosterErrors[code]) || (status === 409 ? "The email is already in use or the required judge set is locked."
        : status === 422 ? "Check the account details, password confirmation or active judge selection." : "Could not save the changes. Try again."));
    } finally { setPending(false); }
  }
  function saveJudge(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const password = values.get("password");
    const confirmPassword = values.get("confirmPassword");
    if (password !== confirmPassword) { setError("The passwords do not match."); return; }
    void action(() => reset ? post(`/judges/${reset.id}`, { action: "password", password, confirmPassword }) : post("/judges", {
      name: values.get("name"), email: values.get("email"), password, confirmPassword, active: values.has("active"),
    }), () => {
      form.reset();
      if (!reset) setPasswordFieldsVersion((version) => version + 1);
      setReset(undefined);
      judges.refresh();
    }, reset ? "Password reset. Previous judge sessions have ended." : "Judge created.");
  }

  return <>
    <PageHeading title="Judges">Manage Judge accounts and round assignments.</PageHeading>
    {message && <p role="status">{message}</p>}{error && <p className="field-error" role="alert">{error}</p>}
    <section className="panel inset"><h2>Create judge</h2>
      <form method="post" action="/api/admin/judges" className="form-stack" onSubmit={saveJudge}>
        <label>Judge name<input name="name" required maxLength={120} /></label>
        <label>Email address<input name="email" type="email" required maxLength={254} /></label>
        <JudgePasswordField key={`initial-${passwordFieldsVersion}`} label="Initial password" name="password" />
        <JudgePasswordField key={`confirm-${passwordFieldsVersion}`} label="Confirm password" name="confirmPassword" />
        <label className="check-row"><input name="active" type="checkbox" defaultChecked /> Active account</label>
        <button className="button button--primary" disabled={pending}>Create judge</button>
      </form>
    </section>
    <section className="panel table-panel"><div className="section-header"><h2>Judge accounts</h2></div>
      {!judges.data ? <DataState error={judges.error} retry={judges.refresh} /> : <div className="table-scroll" tabIndex={0} role="region" aria-label="Judge accounts">
        <table><thead><tr><th>Name</th><th>Email</th><th>Status</th><th>Actions</th></tr></thead><tbody>
          {judges.data.rows.map((judge) => <tr key={judge.id}><th scope="row">{judge.name}</th><td>{judge.email}</td><td>{judge.active ? "Active" : "Inactive"}</td><td>
            <button className="text-link" disabled={pending} onClick={() => void action(() => post(`/judges/${judge.id}`, { action: "status", active: !judge.active }), judges.refresh, judge.active ? "Judge deactivated." : "Judge activated.")}>{judge.active ? "Deactivate" : "Activate"}</button>{" · "}
            <button className="text-link" disabled={pending} onClick={() => { setError(""); setReset(judge); }}>Reset password</button>
          </td></tr>)}
        </tbody></table>
      </div>}
    </section>
    <section className="panel inset"><h2>Round assignments</h2>
      {oneJudge && <p className="muted small">Choose one required judge per round. You can assign the same judge to more than one round.</p>}
      {!rounds.data ? <DataState error={rounds.error} retry={rounds.refresh} /> : !rounds.data.rows.length ? <p>Open an active competition to manage its round assignments.</p> : <RoundTabs rounds={rounds.data.rows} value={week} onChange={setSelected} />}
      {week && (!assignment.data ? <DataState error={assignment.error} retry={assignment.refresh} />
        : assignment.data.scale !== judgingScale ? <p role="status">The updated scoring API is unavailable.</p> : <>
        <p>{assignment.data.locked ? "Required judges are locked because scoring has started." : "Choose the required judges before scoring begins."}</p>
        <form method="post" className="form-stack" key={`${week}:${assignment.data.judgeIds.join(",")}`} onSubmit={(event) => {
          event.preventDefault();
          const judgeIds = new FormData(event.currentTarget).getAll("judge");
          void action(() => post(`/judging/weeks/${week}`, { judgeIds,competitionId:assignment.data?.competitionId }), assignment.refresh, "Required judges saved.");
        }}><fieldset className="form-stack" disabled={pending || assignment.data.locked}>
          {(judges.data?.rows ?? []).map((judge) => <label className="check-row" key={judge.id}><input name="judge" type={oneJudge ? "radio" : "checkbox"} value={judge.id}
            required={oneJudge && judge.active}
            defaultChecked={assignment.data?.judgeIds.includes(judge.id) && (judge.active || assignment.data.locked)} disabled={!judge.active} /> {judge.name}{judge.active ? "" : " (inactive)"}</label>)}
          <button className="button button--primary">Save required judges</button>
        </fieldset></form>
        {assignment.data.missingJudges && !assignment.data.judgeIds.length && <p role="status">No required judges are assigned.</p>}
        {assignment.data.missingJudges?.filter((judge) => judge.missing || !judge.active).map((judge) => <div key={judge.id} className="form-stack">
          <p role="status">{judge.name} · {judge.active ? "Active" : "Inactive"} · {judge.missing} unfinished reviews</p>
          {judge.canReplace && <form className="form-stack" onSubmit={(event) => {
            event.preventDefault();
            const input = new FormData(event.currentTarget);
            void action(() => post(`/judging/weeks/${week}`, { competitionId:assignment.data?.competitionId,reassign: { from: judge.id, to: input.get("replacement"), reason: input.get("reason") } }),
              assignment.refresh, "Replacement judge assigned.");
          }}>
            <label>Replacement judge<select name="replacement" required><option value="">Select an active judge</option>
              {judges.data?.rows.filter((candidate) => candidate.active && !assignment.data?.judgeIds.includes(candidate.id))
                .map((candidate) => <option value={candidate.id} key={candidate.id}>{candidate.name}</option>)}
            </select></label>
            <label>Reason<textarea name="reason" minLength={10} maxLength={1000} required /></label>
            <button className="button button--secondary" disabled={pending}>Reassign judge</button>
          </form>}
        </div>)}
        {Boolean(assignment.data.assignmentHistory?.length) && <details>
          <summary>Audited replacements</summary>
          <ul>{assignment.data.assignmentHistory?.map(({ previousJudge,replacementJudge,reason,assignedAt },index) =>
            <li key={assignedAt+index}><time dateTime={assignedAt}>{new Intl.DateTimeFormat("en-IN",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata"}).format(new Date(assignedAt))} IST</time>
              {" · "}{previousJudge}{" → "}{replacementJudge}{" · "}{reason}</li>)}</ul>
        </details>}
      </>)}
    </section>
    {reset && <Modal title={`Reset password for ${reset.name}`} onClose={() => setReset(undefined)}>
      <form method="post" action={`/api/admin/judges/${reset.id}`} className="form-stack" onSubmit={saveJudge}>
        <JudgePasswordField label="New password" name="password" />
        <JudgePasswordField label="Confirm password" name="confirmPassword" />
        {error && <p className="field-error" role="alert">{error}</p>}
        <button className="button button--primary" disabled={pending}>Set new password</button>
      </form>
    </Modal>}
  </>;
}
