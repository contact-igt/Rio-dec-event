"use client";

import { roundLabel } from "../lib/api";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { adminAsset, dateTime, entryReference, type Entry, type Page, type Person, type Round } from "../lib/api";
import { formatJudgingScore } from "../lib/judging-scale";
import { DataState, PrivatePhoto, RoundTabs, useAdminData } from "./live";
import { ParticipantDetails } from "./participant-details";
import { EmptyState, PageHeading, Pagination, SearchField, Status } from "./ui";

const tabs = {
  participants: "Participants", submissions: "Submissions", rankings: "Rankings", shortlists: "Shortlists", winners: "Winners",
} as const;
type Tab = keyof typeof tabs;
type ResultRow = {
  submissionId:string; participantId:string; name?:string; score?:number|null; rank?:number; position?:number;
  week?:number; prizeTitle?:string|null; prizeDetails?:string|null;
};
const pageSize = 8;
const score = (value?:number|null) => value == null ? "—" : formatJudgingScore(value);

function RecordsTable({ label, headers, children }: { label:string; headers:string[]; children:ReactNode }) {
  return <div className="table-scroll" role="region" aria-label={label} tabIndex={0}>
    <table><thead><tr>{headers.map((header) => <th scope="col" key={header}>{header}</th>)}</tr></thead>
      <tbody>{children}</tbody></table>
  </div>;
}

export function CompetitionRecords({ id, name }: { id:string; name:string }) {
  const params = useSearchParams();
  const tabParam = params.get("tab") ?? "";
  const tab:Tab = Object.hasOwn(tabs,tabParam) ? tabParam as Tab : "participants";
  const weekNumber = Number(params.get("round"));
  const search = params.get("q")?.slice(0,100) ?? "";
  const requestedPage = params.get("page") ?? "";
  const page = /^[1-9]\d{0,3}$/.test(requestedPage) ? Number(requestedPage) : 1;
  const root = "/competitions/"+id+"/history";
  const rounds = useAdminData<{ rows:Round[] }>(root+"/rounds");
  const weeks = rounds.data?.rows ?? [];
  const week = weeks.some(({ number }) => number===weekNumber) ? weekNumber : weeks[0]?.number;
  const query = `page=${page}&limit=${pageSize}&q=${encodeURIComponent(search)}`;
  const people = useAdminData<Page<Person>>(week && tab==="participants" ? `${root}/participants?round=${week}&${query}` : null);
  const entries = useAdminData<Page<Entry>>(week && tab==="submissions" ? `${root}/submissions?round=${week}&${query}` : null);
  const rankings = useAdminData<Page<ResultRow> & { published?:{ recordedAt:string }|null }>(
    week && (tab==="rankings" || tab==="shortlists") ? `${root}/rankings/${week}?view=${tab}&${query}` : null);
  const showRank = tab==="rankings" || Boolean(rankings.data?.rows.some((row) => row.rank !== undefined));
  const awards = useAdminData<{ rows:ResultRow[] }>(tab==="winners" ? root+"/awards" : null);
  const [selection,setSelection] = useState<Person>();
  function change(values:Record<string,string|number|undefined>, replace = false) {
    const next = new URLSearchParams(params);
    for (const [key,value] of Object.entries(values)) {
      if (value === undefined || value === "") next.delete(key);
      else next.set(key,String(value));
    }
    const update = replace ? window.history.replaceState : window.history.pushState;
    update.call(window.history,null,"","/competitions?"+next);
  }
  function entryHref(reference:string) {
    const detail = new URLSearchParams({ history:id,tab,page:String(page),q:search });
    if (week) detail.set("round",String(week));
    return `/gallery/${encodeURIComponent(reference)}?${detail}`;
  }
  const openEntry = (reference:string) => <Link className="text-link" href={entryHref(reference)}>View entry<span className="sr-only"> {reference}</span></Link>;
  const image = (reference:string) => <div className="record-thumb"><PrivatePhoto id={reference} kind="MAIN" root={root} /></div>;
  const active = tab==="participants" ? people : tab==="submissions" ? entries : rankings;
  const showing = tab==="winners" ? awards : active;
  return <>
    <Link className="text-link back-link" href="/competitions">Back to competitions</Link>
    <PageHeading title={name}>Competition records</PageHeading>
    <nav className="round-tabs" aria-label="Record sections">{Object.entries(tabs).map(([value,label]) =>
      <button key={value} type="button" className="button button--secondary" aria-pressed={tab===value}
        onClick={() => change({ tab:value,round:week,page:1,q:undefined })}>{label}</button>)}</nav>
    {tab!=="winners" && (!rounds.data ? <DataState error={rounds.error} retry={rounds.refresh} /> :
      week ? <RoundTabs rounds={weeks} value={week} onChange={(value) => change({ round:value,page:1 })} /> :
        <div className="panel"><EmptyState title="No weeks configured" /></div>)}
    {(week || tab==="winners") && <section className="panel table-panel">
      <div className="section-header"><h2>{tab==="winners" ? "Published final winners" : tabs[tab]+ " · Week "+week}</h2>
        {tab!=="winners" && <SearchField value={search} placeholder={tab==="participants" ? "Search name, ID or WhatsApp" : "Search name or entry ID"}
          onChange={(q) => change({ q,page:1 },true)} />}</div>
      {!showing.data ? <DataState error={showing.error} retry={showing.refresh} /> : <>
        {tab!=="winners" && active.data && <p className="results-caption" role="status">{active.data.total} {active.data.total===1 ? "record" : "records"}</p>}
        {tab==="participants" && people.data && (people.data.rows.length ?
          <RecordsTable label="Weekly participants" headers={["Registration ID","Participant","WhatsApp","Email","Entries","Details"]}>
            {people.data.rows.map((person) => <tr key={person.publicId}><th scope="row">{person.publicId}</th><td>{person.name}</td>
              <td>{person.whatsapp || "—"}</td><td>{person.email || "—"}</td><td>{person._count.submissions}</td>
              <td><button className="text-link" type="button" onClick={() => setSelection(person)}>View details<span className="sr-only"> for {person.name}</span></button></td></tr>)}
          </RecordsTable> : <EmptyState title={search ? "No matching participants" : "No participants submitted this week"} />)}
        {tab==="submissions" && entries.data && (entries.data.rows.length ? <div className="record-gallery">
          {entries.data.rows.map((entry) => <article className="entry-card" key={entry.publicId}>
            <PrivatePhoto id={entry.publicId} kind="MAIN" root={root} available={entry.images.some(({ kind }) => kind==="MAIN")} />
            <div className="entry-body"><div className="entry-code"><span>{entryReference(entry)}</span><Status value={entry.reviewStatus ?? "Submitted"} /></div>
              <h3>{entry.participant.name}</h3><p className="muted small">{entry.participant.publicId} · {roundLabel(entry.round)}</p>
              <p>Weighted score {score(entry.score)}</p>{openEntry(entryReference(entry))}</div></article>)}
        </div> : <EmptyState title={search ? "No matching submissions" : "No submissions this week"} />)}
        {(tab==="rankings" || tab==="shortlists") && rankings.data && (rankings.data.rows.length ?
          <RecordsTable label={tabs[tab]} headers={[...(showRank ? ["Rank"] : []),"Kolam","Registration ID","Participant","Submission ID","Weighted score","Entry"]}>
            {rankings.data.rows.map((row) => <tr key={row.submissionId}>
              {showRank && <th scope="row">{row.rank ?? "—"}</th>}<td>{image(row.submissionId)}</td>
              <td>{row.participantId}</td><td>{row.name}</td><td>{row.submissionId}</td><td>{score(row.score)}</td><td>{openEntry(row.submissionId)}</td></tr>)}
          </RecordsTable> : <EmptyState title={tab==="shortlists" && !rankings.data.published ? "No shortlist has been published for this week" :
            search ? "No matching entries" : tab==="shortlists" ? "No entries in the published shortlist" : "No scored entries this week"} />)}
        {tab==="shortlists" && rankings.data?.published && <p className="results-caption">Published {dateTime(rankings.data.published.recordedAt)} IST</p>}
        {tab==="winners" && awards.data && (awards.data.rows.length ?
          <RecordsTable label="Final prize winners" headers={["Position","Kolam","Participant","Registration ID","Submission ID","Week","Published score","Prize","Actions"]}>
            {awards.data.rows.map((row) => <tr key={row.position ?? row.submissionId}><th scope="row">{row.position ?? "—"}</th><td>{image(row.submissionId)}</td>
              <td>{row.name ?? "—"}</td><td>{row.participantId}</td><td>{row.submissionId}</td><td>{row.week ?? "—"}</td>
              <td>{score(row.score)}</td><td>{row.prizeTitle ?? "—"}{row.prizeDetails && <p className="small">{row.prizeDetails}</p>}</td>
              <td>{openEntry(row.submissionId)}{id!=="legacy" && row.position && <p><a className="text-link"
                href={adminAsset(`${root}/workflow/final/certificate/${row.position}`,null)}>Certificate</a></p>}</td></tr>)}
          </RecordsTable> : <EmptyState title="No final winners have been published" />)}
        {tab!=="winners" && active.data && <Pagination total={active.data.total} page={page} pageSize={pageSize} onChange={(value) => change({ page:value })} />}
      </>}
    </section>}
    {selection && <ParticipantDetails key={selection.publicId} person={selection} root={root} entryHref={entryHref} onClose={() => setSelection(undefined)} />}
  </>;
}
