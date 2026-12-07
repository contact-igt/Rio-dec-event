"use client";

import { ArrowLeft, ArrowRight } from "lucide-react";
import Link from "next/link";
import { DataState, PrivatePhoto, useAdminData } from "./live";
import { PageHeading, Status } from "./ui";
import { dateTime, entryReference, type EntryDetail as Entry, type ImageKind } from "../lib/api";
import { useWorkspaceProfile } from "./shell";
import { JudgingScore } from "./judging-score";

const photoKinds: ImageKind[] = ["MAIN", "VERIFICATION"];

export function EntryDetail({ id }: { id: string }) {
  const profile = useWorkspaceProfile();
  const judge = profile?.role === "JUDGE";
  const { data: entry, error, refresh } = useAdminData<Entry>(`/submissions/${id}`);
  const person = entry?.participant;
  return <>
    <Link className="text-link back-link" href="/gallery"><ArrowLeft size={17} /> Back to gallery</Link>
    <PageHeading title={entry ? entryReference(entry) : id} action={entry && <Status value="Submitted" />}>
      {entry && person ? `${person.name} · Week ${entry.round.number} · Slot ${entry.slot}` : "Entry details"}
    </PageHeading>
    {!entry || !person ? <DataState error={error} retry={refresh} /> : <div className="review-layout">
      <section className="panel inset">
        <h2>Submission photos</h2>
        <div className="review-photos">{photoKinds.map((kind) => <figure key={kind}>
          <PrivatePhoto id={entry.publicId} kind={kind} available={entry.images.some((image) => image.kind === kind)} enlarge />
          <figcaption>{kind === "MAIN" ? "Kolam photo" : "Participant verification photo"}</figcaption>
        </figure>)}</div>
        {!judge && Boolean(entry.photoMatches?.length) && <aside>
          <h3>Possible duplicate photos</h3>
          <p>Review these matches alongside the original photographs.</p>
          <ul>{entry.photoMatches?.map(({ entry: match, kind, exact }) => <li key={match + kind}>
            <Link className="text-link" href={`/gallery/${match}`}>{match}</Link> · {exact ? "Exact match" : "Similar image"} · {kind === "MAIN" ? "Kolam" : "Verification"}
          </li>)}</ul>
        </aside>}
      </section>
      <div className="stack">
        <section className="panel inset"><h2>Entry details</h2><dl className="detail-grid compact">
          <div><dt>Participant</dt><dd>{person.name}</dd></div><div><dt>Registration ID</dt><dd>{person.publicId}</dd></div>
          <div><dt>Week and slot</dt><dd>Week {entry.round.number}, slot {entry.slot}</dd></div>
          <div><dt>Submitted (IST)</dt><dd>{dateTime(entry.submittedAt)}</dd></div>
          {!judge && <><div><dt>Father’s or husband’s name</dt><dd>{person.relationName}</dd></div>
          <div><dt>Locality</dt><dd>{person.locality}</dd></div></>}
        </dl></section>
        {profile?.judging ? <JudgingScore id={id} judge={judge} /> : <section className="panel inset"><h2>Manual review</h2>
          <p className="muted small">Scoring and review storage are pending approval.</p>
          <fieldset className="form-stack" disabled>
            <label>Marks <input type="number" /></label><label>Remarks <textarea rows={3} /></label>
            <button className="button button--primary">Save review</button>
          </fieldset>
        </section>}
      </div>
    </div>}
    {entry && <div className="entry-navigation">
      {entry.previous && <Link className="button button--secondary" href={`/gallery/${entry.previous}`}><ArrowLeft size={16} /> Previous entry</Link>}
      {entry.next && <Link className="button button--secondary" href={`/gallery/${entry.next}`}>Next entry <ArrowRight size={16} /></Link>}
    </div>}
  </>;
}
