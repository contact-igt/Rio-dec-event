"use client";

import { ClientWorkflowView } from "../../../components/client-workflow";
import { useWorkspaceProfile } from "../../../components/shell";

import { useState } from "react";
import Link from "next/link";
import { DataState, RoundTabs, useAdminData } from "../../../components/live";
import { EmptyState, PageHeading, Pagination } from "../../../components/ui";
import { formatJudgingScore } from "../../../lib/judging-scale";
import type { Round } from "../../../lib/api";

export type ResultWeek = { rows: { participantId: string; name?: string; entryIds: string[]; average: number; rank: number; tied: boolean; eligible: boolean }[];
  incomplete: number; closed: boolean; winnerCount: number | null; rulesReady: boolean; canPublish: boolean; amending?: boolean;
  publishedSnapshot?: { participantId: string; submissionId: string }[];
  total: number; page: number; limit: number; certificatesEnabled: boolean;
  publication: { state: string; version: number; winners: { participantId: string; submissionId: string }[]; resolution: string } | null };

export default function Rankings() {
  return useWorkspaceProfile()?.clientWorkflow ? <ClientWorkflowView view="ranking" /> : <LegacyRankings />;
}

function LegacyRankings() {
  const [selected, setSelected] = useState<number>();
  const [page, setPage] = useState(1);
  const rounds = useAdminData<{ rows: Round[] }>("/rounds");
  const week = selected ?? rounds.data?.rows[0]?.number;
  const result = useAdminData<ResultWeek>(week ? `/results/${week}?page=${page}` : null);
  return <>
    <PageHeading title="Weekly rankings">The highest fully judged entry per participant. Equal scores are flagged for review.</PageHeading>
    {rounds.data ? <RoundTabs rounds={rounds.data.rows} value={week} onChange={(value) => { setSelected(value); setPage(1); }} />
      : <DataState error={rounds.error} retry={rounds.refresh} />}
    {week ? !result.data ? <DataState error={result.error} retry={result.refresh} /> :
      <section className="panel table-panel page-section">
        {result.data.incomplete > 0 && <p className="results-caption" role="status">{result.data.incomplete} incomplete entries. Rankings are provisional.</p>}
        {result.data.rows.length ? <div className="table-scroll" role="region" aria-label="Rankings" tabIndex={0}>
          <table><thead><tr><th>Rank</th><th>Registration ID</th><th>Participant Name</th><th>Submission ID</th><th>Score</th><th>Review</th></tr></thead>
            <tbody>{result.data.rows.map((entry) => <tr key={entry.participantId}><td>{entry.rank}</td><th scope="row">{entry.participantId}</th>
              <td>{entry.name ?? "—"}</td><td>{entry.entryIds.map((id, index) => <span key={id}>{index > 0 && " · "}<Link className="text-link" href={"/gallery/" + id}>{id}</Link></span>)}</td>
              <td>{formatJudgingScore(entry.average)}</td><td>{entry.tied ? "Tie review required" : "Fully judged"}</td></tr>)}</tbody>
          </table></div> : <EmptyState title="No fully judged entries" />}
        <Pagination total={result.data.total} page={page} pageSize={result.data.limit} onChange={setPage} />
      </section> : rounds.data && <EmptyState title="No competition weeks configured" />}
  </>;
}
