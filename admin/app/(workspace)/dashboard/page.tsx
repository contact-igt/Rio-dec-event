"use client";

import { ArrowRight, CalendarDays, CheckCircle2, Clock3, Images, Users } from "lucide-react";
import Link from "next/link";
import { ClientWorkflowView } from "../../../components/client-workflow";
import { useWorkspaceProfile } from "../../../components/shell";
import { ReturningCodeRequests } from "../../../components/returning-code-requests";
import { DataState, useAdminData } from "../../../components/live";
import { EmptyState, PageHeading, Status } from "../../../components/ui";
import { dateTime, shortDate, type Dashboard } from "../../../lib/api";

export default function DashboardPage() {
  const clientWorkflow = useWorkspaceProfile()?.clientWorkflow;
  const { data, error, refresh } = useAdminData<Dashboard>("/dashboard");
  const progress = useAdminData<{ weeks: { total: number; completed?: number; pending: number }[] }>(clientWorkflow ? "/workflow" : null);
  const current = data?.rounds.find((round) => round.number === data.currentRound);
  const totals = [
    { label: "Registered participants", count: data?.participants, icon: Users, tone: "pink" },
    { label: "Completed submissions", count: data?.submissions, icon: Images, tone: "lavender" },
    ...(progress.data ? [
      { label: "Completed reviews", count: progress.data.weeks.reduce((sum, week) => sum + (week.completed ?? week.total - week.pending), 0), icon: CheckCircle2, tone: "green" },
      { label: "Pending reviews", count: progress.data.weeks.reduce((sum, week) => sum + week.pending, 0), icon: Clock3, tone: "pink" },
    ] : []),
  ];
  const scale = Math.max(1, ...(data?.rounds.map((round) => round._count.submissions) ?? []));
  return <>
    <PageHeading title="Competition overview" action={<button className="button button--secondary" onClick={refresh}>Refresh dashboard</button>}>
      Track registrations and completed submissions.
    </PageHeading>
    <ReturningCodeRequests />
    {!data ? <DataState error={error} retry={refresh} /> : <>
      <div className="stats">{totals.map(({ label, count, icon: Icon, tone }) => <section key={label} className="stat panel">
        <div className={`stat-icon stat-icon--${tone}`}><Icon size={21} aria-hidden /></div>
        <div><h2>{label}</h2><strong>{count}</strong></div>
      </section>)}</div>
      {clientWorkflow && <ClientWorkflowView view="dashboard" />}
      <div className="dashboard-split">
        <section className="panel inset"><h2>Weekly submissions</h2>
          {data.rounds.length ? <div className="chart" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(70px,1fr))" }} aria-label="Weekly submission totals">
            {data.rounds.map((round) => <div className="chart-column" key={round.number}>
              <div className="bar-track"><div className="chart-bar" style={{ height: `${round._count.submissions / scale * 88}%` }}><span>{round._count.submissions}</span></div></div>
              <span className="bar-label">Week {round.number}</span>
            </div>)}
          </div> : <EmptyState title="No rounds recorded" />}
        </section>
        <section className="panel inset">
          <div className="section-title"><CalendarDays size={20} aria-hidden /><h2>Competition timeline</h2></div>
          <p className="muted small">{current ? `Current round: Week ${current.number}` : "No round is currently open."}</p>
          <ol className="timeline">{data.rounds.map((round) => <li className={current?.number === round.number ? "timeline-active" : ""} key={round.number}>
            <div><strong>Week {round.number}</strong><span>{shortDate(round.opensAt)} – {shortDate(round.closesAt)}</span></div>
            {current?.number === round.number && <Status value="Open" />}
          </li>)}</ol>
          <Link href="/rounds" className="text-link">View schedule <ArrowRight size={15} /></Link>
        </section>
      </div>
      <section className="panel table-panel">
        <div className="section-header"><h2>Recent submissions</h2><Link href="/gallery" className="text-link">Open gallery <ArrowRight size={15} /></Link></div>
        {data.recent.length ? <div className="table-scroll" role="region" aria-label="Recent submissions" tabIndex={0}>
          <table><thead><tr><th>Registration ID</th><th>Participant Name</th><th>Submission ID</th><th>Week</th><th>Submitted (IST)</th><th>Entry</th></tr></thead>
            <tbody>{data.recent.map((entry) => <tr key={entry.publicId}>
              <th scope="row">{entry.participant.publicId}</th><td>{entry.participant.name}</td><td>{entry.submissionId ?? entry.publicId}</td><td>Week {entry.round.number}</td>
              <td>{dateTime(entry.submittedAt)}</td><td><Link className="text-link" href={`/gallery/${entry.submissionId ?? entry.publicId}`}>View <span className="sr-only">{entry.submissionId ?? entry.publicId}</span></Link></td>
            </tr>)}</tbody>
          </table>
        </div> : <EmptyState title="No completed submissions yet" />}
      </section>
    </>}
  </>;
}
