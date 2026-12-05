"use client";

import { CalendarDays } from "lucide-react";
import { DataState, useAdminData } from "../../../components/live";
import { EmptyState, PageHeading, Status } from "../../../components/ui";
import { dateTime, type Round } from "../../../lib/api";

export default function Rounds() {
  const rounds = useAdminData<{ rows: Round[] }>("/rounds");
  return <>
    <PageHeading title="Rounds & schedule" action={<button className="button button--secondary" onClick={rounds.refresh}>Refresh rounds</button>}>Competition periods and completed entries recorded in the database.</PageHeading>
    {!rounds.data ? <DataState error={rounds.error} retry={rounds.refresh} /> : rounds.data.rows.length ?
      <div className="round-grid">{rounds.data.rows.map((round) => <section className="panel inset round-card" key={round.number}>
        <div className="section-title"><CalendarDays size={20} aria-hidden /><h2>Week {round.number}</h2>
          <Status value={round.status === "OPEN" ? "Open" : round.status === "CLOSED" ? "Closed" : "Planned"} /></div>
        <dl className="detail-grid">
          <div><dt>Opens (IST)</dt><dd>{dateTime(round.opensAt)}</dd></div><div><dt>Closes (IST)</dt><dd>{dateTime(round.closesAt)}</dd></div>
          <div><dt>Completed submissions</dt><dd>{round._count.submissions}</dd></div>
          <div><dt>Winner announcement</dt><dd>Unavailable</dd></div>
        </dl>
      </section>)}</div> : <div className="panel"><EmptyState title="No rounds recorded" /></div>}
  </>;
}
