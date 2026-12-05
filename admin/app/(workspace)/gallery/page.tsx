"use client";

import { ArrowUpRight, CalendarDays } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { DataState, PrivatePhoto, RoundTabs, useAdminData } from "../../../components/live";
import { EmptyState, PageHeading, Pagination, SearchField, Status } from "../../../components/ui";
import { shortDate, type Entry, type Page, type Round } from "../../../lib/api";

export default function Gallery() {
  const [selectedWeek, setSelectedWeek] = useState<number | null>();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState("newest");
  const rounds = useAdminData<{ rows: Round[]; currentRound: number | null }>("/rounds");
  const week = (selectedWeek === undefined ? rounds.data?.currentRound : selectedWeek) ?? undefined;
  const entries = useAdminData<Page<Entry>>(rounds.data ?
    `/submissions?page=${page}&limit=8&q=${encodeURIComponent(search)}&sort=${sort}${week ? `&round=${week}` : ""}` : null);
  const round = rounds.data?.rows.find((item) => item.number === week);
  return <>
    <PageHeading title="Weekly Kolam gallery" action={<button className="button button--secondary" onClick={() => { entries.refresh(); rounds.refresh(); }}>Refresh gallery</button>}>
      Browse completed entries and open the two uploaded photographs.
    </PageHeading>
    {!rounds.data ? <DataState error={rounds.error} retry={rounds.refresh} /> : <div className="week-row">
      <RoundTabs rounds={rounds.data.rows} value={week} onChange={(value) => { setSelectedWeek(value ?? null); setPage(1); }} includeAll />
      {round && <div className="round-period"><CalendarDays size={18} aria-hidden /><div><strong>Week {round.number}</strong><span>{shortDate(round.opensAt)} – {shortDate(round.closesAt)}</span></div></div>}
    </div>}
    <div className="panel filter-bar">
      <SearchField value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Search name, registration ID or entry ID" />
      <button className="button button--quiet" onClick={() => { setSearch(""); setSelectedWeek(undefined); setSort("newest"); setPage(1); }}>Clear filters</button>
    </div>
    <div className="gallery-meta"><p role="status"><strong>{entries.data ? `${entries.data.total} ${entries.data.total === 1 ? "entry" : "entries"}` : "Completed entries"}</strong><span>{week ? `Week ${week}` : "All weeks"}</span></p>
      <label className="sort">Sort by <select value={sort} onChange={(event) => { setSort(event.target.value); setPage(1); }}><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></label>
    </div>
    {!entries.data ? <DataState error={entries.error} retry={entries.refresh} /> : <>
      {entries.data.rows.length ? <div className="gallery-grid">{entries.data.rows.map((entry) =>
        <article className="entry-card panel" key={entry.publicId}>
          <PrivatePhoto id={entry.publicId} kind="MAIN" available={entry.images.some((image) => image.kind === "MAIN")} />
          <div className="entry-body"><div className="entry-code"><span>{entry.publicId}</span><Status value="Submitted" /></div>
            <h2>{entry.participant.name}</h2><p className="muted small">Registration ID {entry.participant.publicId} · Week {entry.round.number} · {shortDate(entry.submittedAt)}</p>
            <Link className="button button--secondary" href={`/gallery/${entry.publicId}`}>View entry <ArrowUpRight size={16} /><span className="sr-only"> {entry.publicId}</span></Link>
          </div>
        </article>,
      )}</div> : <div className="panel"><EmptyState title="No completed entries match">Try another week or search term.</EmptyState></div>}
      <Pagination total={entries.data.total} page={page} pageSize={8} onChange={setPage} />
    </>}
  </>;
}
