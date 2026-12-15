"use client";

import { ParticipantDetails } from "../../../components/participant-details";
import { useState } from "react";
import { DataState, useAdminData } from "../../../components/live";
import { EmptyState, PageHeading, Pagination, SearchField } from "../../../components/ui";
import { adminAsset, shortDate, type Page, type Person, type Round } from "../../../lib/api";
import { useCompetitionSelection, useWorkspaceProfile } from "../../../components/shell";

export default function Participants() {
  const judge = useWorkspaceProfile()?.role === "JUDGE";
  const competition = useCompetitionSelection();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Person | null>(null);
  const rounds = useAdminData<{ rows:Round[] }>("/rounds");
  const [week,setWeek] = useState<number>();
  const currentWeek = rounds.data?.rows.some((row) => row.number===week) ? week : undefined;
  const { data, error, refresh } = useAdminData<Page<Person>>(`/participants?page=${page}&limit=8&q=${encodeURIComponent(search)}${currentWeek ? "&round="+currentWeek : ""}`);
  return <>
    <PageHeading title="Participants" action={<><button className="button button--secondary" onClick={refresh}>Refresh participants</button>
      {!judge && competition && competition.id !== "legacy" && <a className="button button--secondary"
        href={adminAsset("/participants/export.csv",competition.id)} download>Export participants</a>}</>}>
      Search registration details and completed submission history.
    </PageHeading>
    <section className="panel table-panel">
      <div className="filter-bar">
        <label>Participation <select value={currentWeek ?? ""} onChange={(event) => {
          setWeek(Number(event.currentTarget.value) || undefined);setPage(1);setSelected(null);
        }}>
          <option value="">All Participants</option>
          {rounds.data?.rows.map(({ number }) => <option value={number} key={number}>Week {number}</option>)}
        </select></label>
        <SearchField value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder={judge ? "Search name or registration ID" : "Search name, registration ID or WhatsApp"} />
        <button className="button button--quiet" type="button" onClick={() => { setSearch(""); setPage(1); }}>Clear search</button>
      </div>
      {!data ? <DataState error={error} retry={refresh} /> : <>
        <div role="status" className="results-caption">{data.total} {data.total === 1 ? "participant" : "participants"}</div>
        {data.rows.length ? <div className="table-scroll" role="region" aria-label="Participant records" tabIndex={0}>
          <table><thead><tr><th>Registration ID</th><th>Participant Name</th>{!judge && <><th>Age</th><th>WhatsApp</th><th>Email</th><th>Locality</th><th>Registered</th></>}<th>{currentWeek ? `Week ${currentWeek} entries` : "Total entries"}</th><th>Details</th></tr></thead>
            <tbody>{data.rows.map((person) => <tr key={person.publicId}>
              <th scope="row">{person.publicId}</th><td>{person.name}</td>{!judge && <><td>{person.age}</td><td>{person.whatsapp}</td><td>{person.email ?? "—"}</td>
              <td>{person.locality}</td><td>{shortDate(person.createdAt)}</td></>}<td>{person._count.submissions}</td>
              <td><button type="button" className="text-link" onClick={() => setSelected(person)}>View <span className="sr-only">details for {person.name}</span></button></td>
            </tr>)}</tbody>
          </table>
        </div> : <EmptyState title={search ? "No participants match" : currentWeek ? "No participants submitted entries this week" : "No participants registered"} />}
        <Pagination total={data.total} page={page} pageSize={8} onChange={setPage} />
      </>}
    </section>
    {selected && <ParticipantDetails person={selected} key={selected.publicId} onClose={() => setSelected(null)} />}
  </>;
}
