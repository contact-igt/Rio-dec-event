"use client";

import { roundLabel } from "../lib/api";
import Link from "next/link";
import { useState } from "react";
import { DataState, PrivatePhoto, useAdminData } from "./live";
import { Modal, Pagination, Status } from "./ui";
import { dateTime, entryReference, type Person, type ParticipantDetail } from "../lib/api";
import { useWorkspaceProfile } from "./shell";
import { instagramStatusLabels } from "./instagram-verification";

export function ParticipantDetails({ person, onClose, root = "", entryHref }: { person: Pick<Person,"publicId"|"name">; onClose(): void; root?:string; entryHref?(id:string):string }) {
  const judge = useWorkspaceProfile()?.role === "JUDGE";
  const [page, setPage] = useState(1);
  const { data, error, refresh } = useAdminData<ParticipantDetail>(`${root}/participants/${person.publicId}?page=${page}&limit=5`);
  return <Modal title={person.name} onClose={onClose}>
    {!data ? <DataState error={error} retry={refresh} /> : <>
      <p className="muted">Registration ID {data.publicId}</p>
      {!judge && <dl className="detail-grid">
        <div><dt>Father’s or husband’s name</dt><dd>{data.relationName || "—"}</dd></div>
        <div><dt>Age</dt><dd>{data.age}</dd></div><div><dt>WhatsApp</dt><dd>{data.whatsapp}</dd></div>
        <div><dt>Email</dt><dd>{data.email ?? "Not provided"}</dd></div><div><dt>Locality</dt><dd>{data.locality}</dd></div>
        <div><dt>Full address</dt><dd style={{ whiteSpace: "pre-line" }}>{data.address || "Not provided"}</dd></div><div><dt>Registered (IST)</dt><dd>{dateTime(data.createdAt)}</dd></div>
        {data.instagramConfirmedAt !== undefined && <div><dt>Instagram follow</dt><dd>{data.instagramConfirmedAt ? `Confirmed · ${dateTime(data.instagramConfirmedAt)}` : "Not recorded"}</dd></div>}
        {data.instagramStatus && <div><dt>Instagram verification</dt><dd>{instagramStatusLabels[data.instagramStatus]}
          {data.instagramProfileUrl && /^https:\/\/www\.instagram\.com\/[a-z0-9_.]+\/$/.test(data.instagramProfileUrl)
            ? <> · <a className="text-link" href={data.instagramProfileUrl} target="_blank" rel="noopener noreferrer">@{data.instagramUsername}</a></> : " · No profile link"}
          {data.instagramReviewedAt && <> · {dateTime(data.instagramReviewedAt)}</>}</dd></div>}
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
          <div><Link className="text-link" href={entryHref?.(entryReference(entry)) ?? `/gallery/${entryReference(entry)}`}>{entryReference(entry)}</Link>
            <span>{roundLabel(entry.round)} · Slot {entry.slot} · {dateTime(entry.submittedAt)}</span>
          </div>
          <div className="history-live-photos">{entry.images.map(({ kind }) => <PrivatePhoto key={kind} id={entry.publicId} kind={kind} root={root} />)}</div>
        </li>,
      )}</ul> : <p className="muted">No completed submissions.</p>}
      <Pagination total={data._count.submissions} page={page} pageSize={5} onChange={setPage} />
    </>}
  </Modal>;
}
