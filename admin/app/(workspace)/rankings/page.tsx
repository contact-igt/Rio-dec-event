"use client";

import { useState } from "react";
import { DataState, RoundTabs, useAdminData } from "../../../components/live";
import { EmptyState, PageHeading } from "../../../components/ui";
import type { Round } from "../../../lib/api";

export default function Rankings() {
  const [week, setWeek] = useState<number>();
  const rounds = useAdminData<{ rows: Round[] }>("/rounds");
  return <>
    <PageHeading title="Weekly rankings">Rankings become available when scoring and tie rules are approved and saved reviews exist.</PageHeading>
    {rounds.data ? <RoundTabs rounds={rounds.data.rows} value={week} onChange={setWeek} includeAll />
      : <DataState error={rounds.error} retry={rounds.refresh} />}
    <section className="panel table-panel page-section">
      <div className="table-scroll" role="region" aria-label="Rankings" tabIndex={0}>
        <table><thead><tr><th>Rank</th><th>Kolam</th><th>Registration ID</th><th>Participant Name</th><th>Submission ID</th><th>Marks</th><th>Review</th></tr></thead></table>
      </div>
      <EmptyState title="Rankings pending integration">{week ? `Week ${week} has no approved rankings.` : "No competition rankings have been recorded."}</EmptyState>
    </section>
  </>;
}
