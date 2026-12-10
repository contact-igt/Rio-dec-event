"use client";

import { ClientWorkflowView } from "../../../components/client-workflow";
import { useWorkspaceProfile } from "../../../components/shell";

import { useState, type FormEvent } from "react";
import { DataState, RoundTabs, useAdminData } from "../../../components/live";
import { EmptyState, PageHeading } from "../../../components/ui";
import { AdminError, adminRequest, type Round } from "../../../lib/api";
import type { ResultWeek } from "../rankings/page";

const prizeLabels = ["First Prize", "Second Prize", "Third Prize"];

function WinnerSelection({ week, data, refresh }: { week: number; data: ResultWeek; refresh(): void }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const current = data.publication;
  const eligible = data.rows.filter((row) => row.eligible);
  const canReview = data.winnerCount !== null && data.winnerCount > 0 && data.rulesReady && data.closed && !data.incomplete && eligible.length >= data.winnerCount;
  async function act(action: "save" | "approve" | "publish", form?: FormData) {
    if (busy) return;
    setBusy(true); setMessage("");
    try {
      await adminRequest("/results/" + week, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, version: current?.version ?? 0, entryIds: form?.getAll("entry"), resolution: form?.get("resolution") }) });
      refresh();
    } catch (error) {
      const status = error instanceof AdminError ? error.status : 500;
      setMessage(status === 422 ? "Select distinct participants in score order and record the decision for any tie."
        : status === 409 ? "The result changed or is incomplete. Refresh before retrying."
          : "Could not confirm the action. Refresh the result before retrying.");
    } finally { setBusy(false); }
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void act("save", new FormData(event.currentTarget));
  }
  return <section className="panel inset page-section">
    {data.amending && <><p role="status">Published results stay in place until this revised selection is approved and published.</p>
      <ol>{data.publishedSnapshot?.map((entry, index) => <li key={entry.participantId}>
        {prizeLabels[index] ?? `Place ${index + 1}`} · {entry.participantId}
        {data.certificatesEnabled && <> · <a className="text-link" href={`/api/admin/results/${week}/certificate/${index + 1}`} download>Download published certificate</a></>}
      </li>)}</ol></>}
    <p role="status">{current?.state === "PUBLISHED" ? "Published" : current?.state === "APPROVED" ? "Approved for publication" :
      current?.winners.length ? "Draft awaiting approval" : current ? "Scores changed. Select and review winners again." : "No winner selection saved"}</p>
    {!canReview && current?.state !== "PUBLISHED" && <p>Winner selection requires approved winner rules, a closed week, and completed judging.</p>}
    {current?.state === "PUBLISHED" ? <ol>{current.winners.map((entry, index) => <li key={entry.participantId}>
      {prizeLabels[index] ?? `Place ${index + 1}`} · {entry.participantId} · {entry.submissionId}
      {data.certificatesEnabled && <> · <a className="text-link" href={`/api/admin/results/${week}/certificate/${index + 1}`} download>Download certificate</a></>}
    </li>)}</ol>
      : canReview && <form className="form-stack" onSubmit={save}>
        {Array.from({ length: data.winnerCount ?? 0 }, (_, index) => <label key={index}>{prizeLabels[index] ?? `Place ${index + 1}`}
          <select name="entry" required defaultValue={current?.winners[index]?.submissionId ?? ""}>
            <option value="">Select an entry</option>
            {eligible.flatMap((row) => row.entryIds.map((id) => <option key={id} value={id}>
              {row.participantId} · {row.name} · {id}{row.tied ? " · Tie review" : ""}
            </option>))}
          </select></label>)}
        <label>Tie review decision<textarea name="resolution" maxLength={1000} defaultValue={current?.resolution} /></label>
        <button className="button button--secondary" disabled={busy}>Save selection</button>
      </form>}
    {canReview && current?.state === "DRAFT" && current.winners.length === data.winnerCount && <button className="button button--primary" disabled={busy} onClick={() => void act("approve")}>Approve saved selection</button>}
    {canReview && current?.state === "APPROVED" && (data.canPublish
      ? <button className="button button--primary" disabled={busy} onClick={() => void act("publish")}>Publish approved results</button>
      : <p>Public publication is disabled.</p>)}
    {message && <p role="alert" className="field-error">{message} <button type="button" className="text-link" onClick={refresh}>Refresh</button></p>}
  </section>;
}

export default function Winners() {
  return useWorkspaceProfile()?.clientWorkflow ? <ClientWorkflowView view="winners" /> : <LegacyWinners />;
}

function LegacyWinners() {
  const [selected, setSelected] = useState<number>();
  const rounds = useAdminData<{ rows: Round[] }>("/rounds");
  const week = selected ?? rounds.data?.rows[0]?.number;
  const result = useAdminData<ResultWeek>(week ? `/results/${week}?selection=1` : null);
  return <>
    <PageHeading title="Weekly winners">Review, approve and publish each week’s results.</PageHeading>
    {rounds.data ? <RoundTabs rounds={rounds.data.rows} value={week} onChange={setSelected} />
      : <DataState error={rounds.error} retry={rounds.refresh} />}
    {week ? result.data ? <WinnerSelection key={week + ":" + (result.data.publication?.version ?? 0)} week={week} data={result.data} refresh={result.refresh} />
      : <DataState error={result.error} retry={result.refresh} /> : rounds.data && <EmptyState title="No competition weeks configured" />}
  </>;
}
