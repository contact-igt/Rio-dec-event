"use client";

import { instagramStatusLabels } from "./instagram-verification";

import { roundLabel } from "../lib/api";
import { ArrowLeft, ArrowRight } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { DataState, PrivatePhoto, useAdminData } from "./live";
import { PageHeading, Status } from "./ui";
import { dateTime, type EntryDetail as Entry, type ImageKind } from "../lib/api";
import { useWorkspaceProfile } from "./shell";
import { JudgingScore } from "./judging-score";
import { ClientEntryReview } from "./client-workflow";

const photoKinds: ImageKind[] = ["MAIN", "VERIFICATION"];

export function EntryDetail({ id }: { id: string }) {
  const profile = useWorkspaceProfile();
  const judge = profile?.role === "JUDGE";
  const params = useSearchParams();
  const query = new URLSearchParams();
  for (const key of ["q", "round", "sort", "page", ...(judge ? ["review"] : [])]) {
    const value = params.get(key);
    if (value) query.set(key, value);
  }
  const suffix = query.size ? `?${query}` : "";
  const history = params.get("history");
  const historical = profile?.role === "ADMIN" && history !== null &&
    /^(?:legacy|[a-f0-9-]{36})$/i.test(history);
  const root = historical ? `/competitions/${history}/history` : "";
  const final = !historical && params.get("from") === "final";
  const from = final ? (judge ? "/scoring" : "/rankings") : params.get("from") === "scoring" ? "/scoring" : "/gallery";
  const records = new URLSearchParams(query);
  if (historical) { records.set("records",history); records.set("tab",params.get("tab") ?? "submissions"); }
  const returnLink = historical ? `/competitions?${records}` : from + suffix;
  const detailLink = (reference: string) => `/gallery/${reference}${suffix}${from === "/scoring" ? (suffix ? "&" : "?") + "from=scoring" : ""}`;
  const { data: entry, error, refresh } = useAdminData<Entry>(`${root}/submissions/${id}${suffix}`);
  const person = entry?.participant;
  return <>
    <Link className="text-link back-link" href={returnLink}><ArrowLeft size={17} /> {historical ? "Back to records" : "Back to gallery"}</Link>
    <PageHeading title={entry?.submissionId ?? (entry || error ? "Entry details" : "Loading entry…")} action={entry && <Status value="Submitted" />}>
      {entry && person ? `${person.name} · ${roundLabel(entry.round)} · ${dateTime(entry.submittedAt)}` : "Entry details"}
    </PageHeading>
    {!entry || !person ? <DataState error={error} retry={refresh} /> : <div className="review-layout">
      <section className="panel inset">
        <h2>Submission photos</h2>
        <div className="review-photos">{photoKinds.map((kind) => <figure key={kind}>
          <PrivatePhoto id={entry.publicId} kind={kind} available={entry.images.some((image) => image.kind === kind)} root={root} enlarge />
          <figcaption>{kind === "MAIN" ? "Kolam Photo" : "Person with Kolam"}</figcaption>
        </figure>)}</div>
        {entry.photoCheckStatus && <aside className="page-section" aria-labelledby="photo-review-heading">
          <h3 id="photo-review-heading">Photo duplicate check</h3>
          {entry.photoCheckStatus === "PENDING" ? <p role="status">Photo check pending.</p>
            : entry.photoCheckStatus === "FAILED" ? <p role="status">Photo check failed. Review the photos manually.</p>
            : entry.photoCheckStatus === "PARTIAL" ? <p>Some historical photo data is unavailable for comparison.</p>
            : !entry.photoMatches?.length && <p>No duplicates detected.</p>}
          {entry.photoMatches?.map(match => <details key={match.entry + match.kind + match.sourceKind}>
            <summary>{match.exact ? "Exact duplicate" : "Possible duplicate"} · {match.entry} · Week {match.week} · {match.kind === "MAIN" ? "Kolam Photo" : "Person with Kolam"}</summary>
            <p>{[match.exact && "Matching image content", match.similar && "Visually similar", match.filename && "Similar filename"].filter(Boolean).join(" · ")}</p>
            {match.sourceKind !== match.kind && <p>Compared with this entry’s {match.sourceKind === "MAIN" ? "Kolam Photo" : "Person with Kolam"}.</p>}
            {match.accessible ? <PrivatePhoto id={match.entry} kind={match.kind} root={root} enlarge /> : <p>Photo access is limited to assigned rounds.</p>}
          </details>)}
        </aside>}
      </section>
      <div className="stack">
        <section className="panel inset"><h2>Entry details</h2><dl className="detail-grid compact">
          <div><dt>Participant</dt><dd>{person.name}</dd></div><div><dt>Registration ID</dt><dd>{person.publicId}</dd></div>
          <div><dt>Round and entry number</dt><dd>{roundLabel(entry.round)}, entry {entry.slot}</dd></div>
          <div><dt>Submitted (IST)</dt><dd>{dateTime(entry.submittedAt)}</dd></div>
          {!judge && <><div><dt>Father’s or husband’s name</dt><dd>{person.relationName || "—"}</dd></div>
          <div><dt>Locality</dt><dd>{person.locality}</dd></div>
          {person.instagramStatus && <div><dt>Instagram verification</dt><dd>{instagramStatusLabels[person.instagramStatus]}</dd></div>}</>}
        </dl></section>
        {profile?.clientWorkflow ? <ClientEntryReview id={id} root={root} judge={judge} final={final} scored={profile.weeklyScoring} />
          : !historical && profile?.judging ? <JudgingScore id={id} judge={judge} />
            : <section className="panel inset"><h2>Judge scores</h2><p className="muted small">Scoring is unavailable.</p></section>}
      </div>
    </div>}
    {entry && !final && !historical && <div className="entry-navigation">
      {entry.previous && <Link className="button button--secondary" href={detailLink(entry.previous)}><ArrowLeft size={16} /> Previous entry</Link>}
      {entry.next && <Link className="button button--secondary" href={detailLink(entry.next)}>Next entry <ArrowRight size={16} /></Link>}
    </div>}
  </>;
}
