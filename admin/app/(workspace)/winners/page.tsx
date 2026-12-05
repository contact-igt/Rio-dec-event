"use client";

import { useState } from "react";
import { DataState, RoundTabs, useAdminData } from "../../../components/live";
import { EmptyState, PageHeading } from "../../../components/ui";
import type { Round } from "../../../lib/api";

export default function Winners() {
  const [week, setWeek] = useState<number>();
  const rounds = useAdminData<{ rows: Round[] }>("/rounds");
  return <>
    <PageHeading title="Weekly winners">Winner selection and announcements await approval of the competition rules.</PageHeading>
    {rounds.data ? <RoundTabs rounds={rounds.data.rows} value={week} onChange={setWeek} includeAll />
      : <DataState error={rounds.error} retry={rounds.refresh} />}
    <section className="panel inset page-section">
      <EmptyState title="No winners selected">{week ? `Week ${week} has no approved winners.` : "There are no recorded winner selections."}</EmptyState>
      <div className="winner-fields">{["First place", "Second place", "Third place"].map((place) =>
        <label key={place}>{place}<select disabled><option>Selection pending integration</option></select></label>,
      )}</div>
    </section>
  </>;
}
