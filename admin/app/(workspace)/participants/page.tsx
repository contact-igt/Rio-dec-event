"use client";

import Link from "next/link";
import { useState } from "react";
import { DataState, PrivatePhoto, useAdminData } from "../../../components/live";
import { EmptyState, Modal, PageHeading, Pagination, SearchField, Status } from "../../../components/ui";
import { dateTime, entryReference, shortDate, type Page, type Person, type ParticipantDetail,type Round } from "../../../lib/api";
import { useWorkspaceProfile } from "../../../components/shell";

function Details({ person, onClose }: { person: Person; onClose(): void }) {
  const judge = useWorkspaceProfile()?.role === "JUDGE";
  const [page, setPage] = useState(1);
  const { data, error, refresh } = useAdminData<ParticipantDetail>(`/participants/${person.publicId}?page=${page}&limit=5`);
  return <Modal title={person.name} onClose={onClose}>
    {!data ? <DataState error={error} retry={refresh} /> : <>
      <p className="muted">Registration ID {data.publicId}</p>
      {!judge && <dl className="detail-grid">
        <div><dt>Father’s or husband’s name</dt><dd>{data.relationName}</dd></div>
        <div><dt>Age</dt><dd>{data.age}</dd></div><div><dt>WhatsApp</dt><dd>{data.whatsapp}</dd></div>
        <div><dt>Email</dt><dd>{data.email ?? "Not provided"}</dd></div><div><dt>Locality</dt><dd>{data.locality}</dd></div>
        <div><dt>Full address</dt><dd style={{ whiteSpace: "pre-line" }}>{data.address || "Not provided"}</dd></div><div><dt>Registered (IST)</dt><dd>{dateTime(data.createdAt)}</dd></div>
        {data.instagramConfirmedAt !== undefined && <div><dt>Instagram follow</dt><dd>{data.instagramConfirmedAt ? `Confirmed · ${dateTime(data.instagramConfirmedAt)}` : "Not recorded"}</dd></div>}
        {data.photoUsageConsent !== undefined && <div><dt>Social media photo usage</dt><dd>{data.photoUsageConsent == null
          ? "Not recorded" : `${data.photoUsageConsent ? "Allowed" : "Declined"}${data.photoUsageRecordedAt ? ` · ${dateTime(data.photoUsageRecordedAt)}` : ""}`}</dd></div>}
        <div><dt>Consent (IST)</dt><dd><Status value="Granted" /> {dateTime(data.consentAt)}</dd></div>
      </dl>}
      {data.weeks.length > 0 && <><h3>Weekly submission chances</h3><dl className="detail-grid">
        {data.weeks.map((round) => <div key={round.week}><dt>Week {round.week}</dt>
          <dd>{round.completed} completed{round.remaining === null ? "" : ` · ${round.remaining} remaining`}</dd></div>)}
      </dl></>}
      <h3>Submission history</h3>
      {data.submissions.length ? <ul className="history">{data.submissions.map((entry) =>
        <li key={entry.publicId}>
          <div><Link className="text-link" href={`/gallery/${entryReference(entry)}`}>{entryReference(entry)}</Link>
            <span>Week {entry.round.number} · Slot {entry.slot} · {dateTime(entry.submittedAt)}</span>
          </div>
          <div className="history-live-photos">{entry.images.map(({ kind }) => <PrivatePhoto key={kind} id={entry.publicId} kind={kind} />)}</div>
        </li>,
      )}</ul> : <p className="muted">No completed submissions.</p>}
      <Pagination total={data._count.submissions} page={page} pageSize={5} onChange={setPage} />
    </>}
  </Modal>;
}

export default function Participants() {
  const judge = useWorkspaceProfile()?.role === "JUDGE";
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Person | null>(null);
  const rounds = useAdminData<{ rows:Round[] }>("/rounds");
  const [week,setWeek] = useState<number>();
  const currentWeek = rounds.data?.rows.some((row) => row.number===week) ? week : undefined;
  const { data, error, refresh } = useAdminData<Page<Person>>(`/participants?page=${page}&limit=8&q=${encodeURIComponent(search)}${currentWeek ? "&round="+currentWeek : ""}`);
  return <>
    <PageHeading title="Participants" action={<button className="button button--secondary" onClick={refresh}>Refresh participants</button>}>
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
    {selected && <Details person={selected} key={selected.publicId} onClose={() => setSelected(null)} />}
  </>;
}
