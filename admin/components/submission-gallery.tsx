"use client";

import { roundLabel } from "../lib/api";
import { ArrowUpRight, CalendarDays } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { DataState, PrivatePhoto, RoundTabs, useAdminData } from "./live";
import { EmptyState, PageHeading, Pagination, SearchField, Status } from "./ui";
import { entryReference, shortDate, type Entry, type Page, type Round } from "../lib/api";
import { useWorkspaceProfile } from "./shell";

export function SubmissionGallery({ scoring = false }: { scoring?: boolean }) {
  const profile = useWorkspaceProfile();
  const judge = profile?.role === "JUDGE";
  const params = useSearchParams();
  const initialWeek = params.get("round");
  const [selectedWeek, setSelectedWeek] = useState<number | null | undefined>(
    initialWeek === "all" ? null : initialWeek && /^[1-9]\d{0,8}$/.test(initialWeek) ? Number(initialWeek) : undefined);
  const [search, setSearch] = useState(params.get("q")?.slice(0, 100) ?? "");
  const [page, setPage] = useState(Math.max(1, Math.min(9999, Number(params.get("page")) || 1)));
  const [sort, setSort] = useState(params.get("sort") === "oldest" ? "oldest" : "newest");
  const [review, setReview] = useState(params.get("review") === "reviewed" ? "reviewed" : params.get("review") === "pending" ? "pending" : "");
  const rounds = useAdminData<{ rows: Round[]; currentRound: number | null }>("/rounds");
  const week = (selectedWeek === undefined && !profile?.weeklyScoring ? rounds.data?.currentRound : selectedWeek) ?? undefined;
  const entries = useAdminData<Page<Entry>>(rounds.data ?
    `/submissions?page=${page}&limit=8&q=${encodeURIComponent(search)}&sort=${sort}${week ? `&round=${week}` : ""}${judge && review ? `&review=${review}` : ""}` : null);
  const reviewed = useAdminData<Page<Entry>>(judge ? `/submissions?limit=1&review=reviewed${week ? `&round=${week}` : ""}` : null);
  const pending = useAdminData<Page<Entry>>(judge ? `/submissions?limit=1&review=pending${week ? `&round=${week}` : ""}` : null);
  const round = rounds.data?.rows.find((item) => item.number === week);
  const entryQuery = new URLSearchParams({ round: week ? String(week) : "all", q: search, sort, page: String(page) });
  if (judge && review) entryQuery.set("review", review);
  if (scoring) entryQuery.set("from", "scoring");
  return <>
    <PageHeading title={judge && profile?.weeklyScoring ? "Weekly Judging" : judge && profile?.clientWorkflow ? "Weekly Shortlisting" : scoring ? "Scoring" : "Weekly Kolam gallery"} action={<button className="button button--secondary" onClick={() => { entries.refresh(); rounds.refresh(); reviewed.refresh(); pending.refresh(); }}>Refresh gallery</button>}>
      Browse completed entries and open the two uploaded photographs.
    </PageHeading>
    {!rounds.data ? <DataState error={rounds.error} retry={rounds.refresh} /> : <div className="week-row">
      <RoundTabs rounds={rounds.data.rows} value={week} onChange={(value) => { setSelectedWeek(value ?? null); setPage(1); }} includeAll />
      {round && <div className="round-period"><CalendarDays size={18} aria-hidden /><div><strong>{roundLabel(round)}</strong><span>{shortDate(round.opensAt)} – {shortDate(round.closesAt)}</span></div></div>}
    </div>}
    <div className="panel filter-bar">
      <SearchField value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Search name, registration ID or entry ID" />
      {judge && <label className="sort">Review status <select value={review} onChange={(event) => { setReview(event.target.value); setPage(1); }}>
        <option value="">All entries</option><option value="pending">Pending</option><option value="reviewed">Reviewed</option>
      </select></label>}
      <button className="button button--quiet" onClick={() => { setSearch(""); setSelectedWeek(undefined); setSort("newest"); setReview(""); setPage(1); }}>Clear filters</button>
    </div>
    {judge && reviewed.data && pending.data && <p className="muted" role="status">{reviewed.data.total} reviewed · {pending.data.total} pending</p>}
    <div className="gallery-meta"><p role="status"><strong>{entries.data ? `${entries.data.total} ${entries.data.total === 1 ? "entry" : "entries"}` : "Completed entries"}</strong><span>{week ? roundLabel(round ?? { number: week }) : "All weeks"}</span></p>
      <label className="sort">Sort by <select value={sort} onChange={(event) => { setSort(event.target.value); setPage(1); }}><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></label>
    </div>
    {!entries.data ? <DataState error={entries.error} retry={entries.refresh} /> : <>
      {entries.data.rows.length ? <div className="gallery-grid">{entries.data.rows.map((entry) =>
        <article className="entry-card panel" key={entry.publicId}>
          <PrivatePhoto id={entry.publicId} kind="MAIN" available={entry.images.some((image) => image.kind === "MAIN")} />
          <div className="entry-body"><div className="entry-code"><span>{entryReference(entry)}</span><Status value={entry.reviewStatus ?? "Submitted"} /></div>
            <h2>{entry.participant.name}</h2><p className="muted small">Registration ID {entry.participant.publicId} · {roundLabel(entry.round)} · {shortDate(entry.submittedAt)}</p>
            <Link className="button button--secondary" href={`/gallery/${entryReference(entry)}?${entryQuery}`}>{scoring ? "Score entry" : "View entry"} <ArrowUpRight size={16} /><span className="sr-only"> {entryReference(entry)}</span></Link>
          </div>
        </article>,
      )}</div> : <div className="panel"><EmptyState title="No completed entries match">Try another week or search term.</EmptyState></div>}
      <Pagination total={entries.data.total} page={page} pageSize={8} onChange={setPage} />
    </>}
  </>;
}
