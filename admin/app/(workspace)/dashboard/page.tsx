"use client";

import { roundLabel } from "../../../lib/api";
import { ArrowRight, CalendarDays, CheckCircle2, Clock3, Images, Users } from "lucide-react";
import Link from "next/link";
import { useCompetitionSelection, useWorkspaceProfile } from "../../../components/shell";
import { ReturningCodeRequests } from "../../../components/returning-code-requests";
import { DataState, useAdminData } from "../../../components/live";
import { EmptyState, PageHeading, Status } from "../../../components/ui";
import { dateTime, type Dashboard } from "../../../lib/api";

export default function DashboardPage() {
  const clientWorkflow = useWorkspaceProfile()?.clientWorkflow;
  const { data, error, refresh } = useAdminData<Dashboard>("/dashboard");
  const progress = useAdminData<{
    weeks: { week: number; total: number; completed?: number; pending: number; publicationState?: string }[];
    finalRound?: { week: number };
    finalPool: { submissionId: string; participantId: string }[];
    eligibleFinalCount?: number;
    pendingFinal: number;
    finalShortlistPublished?: boolean;
    published?: unknown[];
  }>(clientWorkflow ? "/workflow" : null);
  const competition = useCompetitionSelection();
  const workflow = progress.data;
  const weeks = new Map(workflow?.weeks.map((week) => [week.week,week]));
  const final = workflow?.finalRound ? { total: workflow.finalPool.length, pending: workflow.pendingFinal,
    completed: workflow.finalPool.length-workflow.pendingFinal } : undefined;
  const completed = workflow?.weeks.reduce((sum,week) => sum+(week.completed ?? week.total-week.pending),final?.completed ?? 0);
  const pending = workflow?.weeks.reduce((sum,week) => sum+(week.publicationState === "PUBLISHED" ? 0 : week.pending),final?.pending ?? 0);
  const totals = [
    { label: "Registered participants", count: data?.participants, icon: Users, tone: "pink" },
    { label: "Completed submissions", count: data?.submissions, icon: Images, tone: "lavender" },
    { label: "Completed reviews", count: completed, icon: CheckCircle2, tone: "green" },
    { label: "Pending reviews", count: pending, icon: Clock3, tone: "pink" },
  ];
  return <>
    <PageHeading title={competition?.name ?? "Competition overview"} action={<button className="button button--secondary" onClick={() => { refresh();progress.refresh(); }}>Refresh dashboard</button>}>
      {competition?.status ? `Status: ${competition.status.toLowerCase()}` : "Track registrations and completed submissions."}
    </PageHeading>
    <ReturningCodeRequests />
    {!data ? <DataState error={error} retry={refresh} /> : <>
      <div className="stats">{totals.map(({ label, count, icon: Icon, tone }) => <section key={label} className="stat panel">
        <div className={`stat-icon stat-icon--${tone}`}><Icon size={21} aria-hidden /></div>
        <div><h2>{label}</h2><strong>{count ?? (data.rounds.length ? "—" : 0)}</strong></div>
      </section>)}</div>
      <div className="dashboard-split">
        <section className="panel inset dashboard-week-card"><div className="section-title"><h2>Weekly progress</h2></div>
          {data.rounds.length ? <div className="table-scroll" role="region" aria-label="Weekly progress" tabIndex={0}>
            <table className="compact-table"><thead><tr><th scope="col">Week</th><th scope="col">Submitted</th><th scope="col">Reviewed</th><th scope="col">Pending</th></tr></thead>
              <tbody>{data.rounds.map((round) => {
                const status = round.exclusiveFinal ? final : weeks.get(round.number);
                const unscored = !round.exclusiveFinal && weeks.get(round.number)?.publicationState === "PUBLISHED" && Boolean(status?.pending);
                return <tr key={round.number}><th scope="row">{roundLabel(round)}</th><td>{round._count.submissions}</td>
                  <td>{status ? status.completed ?? status.total-status.pending : "—"}</td><td>{unscored ? `${status?.pending} unscored` : status?.pending ?? "—"}</td></tr>;
              })}</tbody></table>
          </div> : <EmptyState title="No rounds recorded" />}
          {final && workflow && <p className="muted small">{workflow.eligibleFinalCount ?? 0} eligible for the final round · {
            Math.max(0, (workflow.eligibleFinalCount ?? 0) - new Set(workflow.finalPool.map(({ participantId }) => participantId)).size)
          } yet to submit</p>}
        </section>
        <section className="panel inset dashboard-week-card">
          <div className="section-title"><CalendarDays size={20} aria-hidden /><h2>Competition timeline</h2></div>
          {data.rounds.length ? <div className="table-scroll" role="region" aria-label="Competition timeline" tabIndex={0}>
            <table className="compact-table"><thead><tr><th scope="col">Week</th><th scope="col">Opens (IST)</th><th scope="col">Closes (IST)</th><th scope="col">Status</th></tr></thead>
              <tbody>{data.rounds.map((round) => <tr key={round.number}><th scope="row">{roundLabel(round)}</th>
                <td>{dateTime(round.opensAt)}</td><td>{dateTime(round.closesAt)}</td>
                <td><Status value={round.status==="CLOSED" ? "Closed" : round.status!=="OPEN" ? "Upcoming" : competition?.status==="PAUSED" ? "Paused" : "Open"} /></td></tr>)}</tbody></table>
          </div> : <EmptyState title="No schedule configured" />}
          {final && <p className="muted small">
            {workflow?.weeks.filter((week) => week.publicationState === "PUBLISHED").length ?? 0} general shortlists published
            {" · "}{workflow?.finalShortlistPublished ? "Final shortlist published" : "Final shortlist pending"}
            {" · "}{workflow?.published?.length ?? 0} final winners published
          </p>}
          <Link href="/rounds" className="text-link dashboard-view-schedule">View schedule <ArrowRight size={15} /></Link>
        </section>
      </div>
      <section className="panel table-panel">
        <div className="section-header"><h2>Recent submissions</h2><Link href="/gallery" className="text-link">Open gallery <ArrowRight size={15} /></Link></div>
        {data.recent.length ? <div className="table-scroll" role="region" aria-label="Recent submissions" tabIndex={0}>
          <table><thead><tr><th>Registration ID</th><th>Participant Name</th><th>Submission ID</th><th>Week</th><th>Submitted (IST)</th><th>Entry</th></tr></thead>
            <tbody>{data.recent.map((entry) => <tr key={entry.publicId}>
              <th scope="row">{entry.participant.publicId}</th><td>{entry.participant.name}</td><td>{entry.submissionId ?? entry.publicId}</td><td>{roundLabel(entry.round)}</td>
              <td>{dateTime(entry.submittedAt)}</td><td><Link className="text-link" href={`/gallery/${entry.submissionId ?? entry.publicId}`}>View <span className="sr-only">{entry.submissionId ?? entry.publicId}</span></Link></td>
            </tr>)}</tbody>
          </table>
        </div> : <EmptyState title="No completed submissions yet" />}
      </section>
    </>}
  </>;
}
