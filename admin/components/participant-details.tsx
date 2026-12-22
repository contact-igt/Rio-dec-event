"use client";

import { roundLabel, shortDate } from "../lib/api";
import Link from "next/link";
import { useState } from "react";
import { DataState, PrivatePhoto, useAdminData } from "./live";
import { Modal, Pagination, Status } from "./ui";
import { dateTime, entryReference, type Entry, type Person, type ParticipantDetail } from "../lib/api";
import { useWorkspaceProfile } from "./shell";

function istDayGroup(entry: Entry): string {
  if (entry.entryKey && /^\d{4}-\d{2}-\d{2}$/.test(entry.entryKey)) {
    return shortDate(`${entry.entryKey}T00:00:00+05:30`);
  }
  return entry.submittedAt ? shortDate(entry.submittedAt) : "Submitted";
}

function groupByIstDate(entries: Entry[]): { date: string; entries: Entry[] }[] {
  const groups = new Map<string, Entry[]>();
  for (const entry of entries) {
    const key = istDayGroup(entry);
    const list = groups.get(key) ?? [];
    list.push(entry);
    groups.set(key, list);
  }
  return [...groups.entries()].map(([date, list]) => ({ date, entries: list }));
}

export function ParticipantDetails({ person, onClose, root = "", entryHref }: { person: Pick<Person,"publicId"|"name">; onClose(): void; root?:string; entryHref?(id:string):string }) {
  const judge = useWorkspaceProfile()?.role === "JUDGE";
  const [page, setPage] = useState(1);
  const { data, error, refresh } = useAdminData<ParticipantDetail>(`${root}/participants/${person.publicId}?page=${page}&limit=30`);
  const totalSubmissions = data?._count.submissions ?? 0;
  const totalPhotographs = data?.totalPhotos ?? data?.submissions.reduce((sum, entry) => sum + entry.images.length, 0) ?? 0;
  const dateGroups = data ? groupByIstDate(data.submissions) : [];

  return <Modal title={person.name} onClose={onClose}>
    {!data ? <DataState error={error} retry={refresh} /> : <>
      <p className="muted">Registration ID {data.publicId}</p>
      {!judge && <dl className="detail-grid">
        <div><dt>Age</dt><dd>{data.age}</dd></div><div><dt>WhatsApp</dt><dd>{data.whatsapp}</dd></div>
        <div><dt>Locality</dt><dd>{data.locality}</dd></div>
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
      <p className="muted">Total: {totalSubmissions} {totalSubmissions === 1 ? "submission" : "submissions"}, {totalPhotographs} {totalPhotographs === 1 ? "photograph" : "photographs"}</p>
      {dateGroups.length ? <div className="history-groups">
        {dateGroups.map((group) => <section key={group.date} className="history-day-group">
          <h4>{group.date} (IST)</h4>
          <ul className="history">{group.entries.map((entry) =>
            <li key={entry.publicId}>
              <div><Link className="text-link" href={entryHref?.(entryReference(entry)) ?? `/gallery/${entryReference(entry)}`}>{entryReference(entry)}</Link>
                <span>{roundLabel(entry.round)} · Slot {entry.slot} · {dateTime(entry.submittedAt)} · {entry.status}</span>
              </div>
              <div className="history-live-photos">{entry.images.map(({ kind }) => <PrivatePhoto key={kind} id={entry.publicId} kind={kind} root={root} />)}</div>
            </li>,
          )}</ul>
        </section>)}
      </div> : <p className="muted">No completed submissions.</p>}
      <Pagination total={data._count.submissions} page={page} pageSize={30} onChange={setPage} />
    </>}
  </Modal>;
}
