"use client";

import { roundLabel } from "../../../lib/api";
import { ClientWorkflowView } from "../../../components/client-workflow";
import { useWorkspaceProfile } from "../../../components/shell";

import { CalendarDays } from "lucide-react";
import { useState } from "react";
import { DataState, useAdminData } from "../../../components/live";
import { EmptyState, PageHeading, Status } from "../../../components/ui";
import { dateTime, type Round } from "../../../lib/api";

function roundState(round: Round, now: number) {
  if (round.status === "CLOSED" || Date.parse(round.closesAt) <= now) return "Completed";
  if (round.status === "OPEN" && Date.parse(round.opensAt) <= now) return "Open";
  return "Upcoming";
}

export default function Rounds() {
  return useWorkspaceProfile()?.clientWorkflow ? <ClientWorkflowView view="schedule" /> : <LegacyRounds />;
}

function LegacyRounds() {
  const rounds = useAdminData<{ rows: Round[] }>("/rounds");
  const [now, setNow] = useState(Date.now);
  return <>
    <PageHeading title="Rounds & schedule" action={<button className="button button--secondary" onClick={() => { setNow(Date.now()); rounds.refresh(); }}>Refresh rounds</button>}>Competition periods and completed entries recorded in the database.</PageHeading>
    {!rounds.data ? <DataState error={rounds.error} retry={rounds.refresh} /> : rounds.data.rows.length ?
      <div className="round-grid">{rounds.data.rows.map((round) => <section className="panel inset round-card" key={round.number}>
        <div className="section-title"><CalendarDays size={20} aria-hidden /><h2>{roundLabel(round)}</h2>
          <Status value={roundState(round, now)} /></div>
        <dl className="detail-grid">
          <div><dt>Opens (IST)</dt><dd>{dateTime(round.opensAt)}</dd></div><div><dt>Closes (IST)</dt><dd>{dateTime(round.closesAt)}</dd></div>
          <div><dt>Completed submissions</dt><dd>{round._count.submissions}</dd></div>
        </dl>
      </section>)}</div> : <div className="panel"><EmptyState title="No rounds recorded" /></div>}
  </>;
}
