"use client";

import { useState, type KeyboardEvent } from "react";
import { prizePosition, weeks } from "./content";

import type { PublicCompetition } from "./public-competition";

type PublishedWeek = PublicCompetition["weeks"][number];

export function WeeklyWinners({ workflow, loading, failed, retry }: {
  workflow?: PublicCompetition; loading: boolean; failed: boolean; retry(): void;
}) {
  const [selected, setSelected] = useState<number>();
  const rounds: PublishedWeek[] = workflow?.reusable ? workflow.weeks ?? [] : workflow?.active && workflow.weeks?.length ? workflow.weeks :
    weeks.map((_, index) => ({ week: index + 1, publishedAt: null, entries: [] }));
  const active = rounds.find(({ week }) => week === selected) ?? rounds[0];
  function moveTab(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number;
    switch (event.key) {
      case "ArrowLeft": next = (index + rounds.length - 1) % rounds.length; break;
      case "ArrowRight": next = (index + 1) % rounds.length; break;
      case "Home": next = 0; break;
      case "End": next = rounds.length - 1; break;
      default: return;
    }
    event.preventDefault();
    setSelected(rounds[next].week);
    document.getElementById(`shortlist-tab-${rounds[next].week}`)?.focus();
  }

  return <section className="winners-section" id="winners" aria-labelledby="winners-heading">
    <h2 id="winners-heading">Weekly Shortlists</h2>
    {workflow?.demo && <p>Demo results</p>}
    {failed && <p role="status">Could not refresh results. <button type="button" className="text-button" onClick={retry}>Try again</button></p>}
    <div className="tabs" role="tablist" aria-label="Shortlist weeks">{rounds.map(({ week }, index) =>
      <button key={week} type="button" role="tab" id={`shortlist-tab-${week}`} aria-controls={`shortlist-panel-${week}`}
        aria-selected={active?.week === week} tabIndex={active?.week === week ? 0 : -1}
        onClick={() => setSelected(week)} onKeyDown={(event) => moveTab(event,index)}>Week {week}</button>)}</div>
    {rounds.map(({ week,publishedAt,entries }) => <div className="winner-panel" key={week} role="tabpanel"
      id={`shortlist-panel-${week}`} aria-labelledby={`shortlist-tab-${week}`} tabIndex={0} hidden={active?.week !== week}>
      <h3>Week {week} shortlist</h3>
      {loading ? <p role="status">Loading shortlist…</p> : !publishedAt ? <p>Shortlist pending publication.</p> : <>
        <p>{entries.length} shortlisted {entries.length === 1 ? "participant" : "participants"}</p>
        <ul className="detail-list">{entries.map(({ participantId, submissionId }) => <li key={submissionId}>Registration ID {participantId}</li>)}</ul>
      </>}
    </div>)}
    {workflow?.revised && <section className="band" aria-labelledby="final-shortlist-heading">
      <h2 id="final-shortlist-heading">Final Shortlist</h2>
      {workflow.finalShortlist ? <ul className="detail-list">{workflow.finalShortlist.entries.map(({ participantId,submissionId }) =>
        <li key={submissionId}>Registration ID {participantId}</li>)}</ul> : <p>Final shortlist pending publication.</p>}
    </section>}
    <section className="band" aria-labelledby="final-winners-heading">
      <h2 id="final-winners-heading">Final Winners</h2>
      {workflow?.winners?.length ? <ol className="winner-grid">{workflow.winners.map(({ participantId,position,name }, index) =>
        <li className="winner-card" key={participantId}>
          <svg className="landing-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M8 4h8v6a4 4 0 0 1-8 0Zm0 2H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4m-4 2v5m-4 1h8" />
          </svg>
          <h3>{prizePosition(position ?? index+1)}</h3>
          {name && <p><strong>{name}</strong></p>}
          <p>Registration ID {participantId}</p>
        </li>)}</ol> :
        <p>{workflow?.reusable && !workflow.active ? "No competition is active." : "Final winners are pending publication."}</p>}
    </section>
  </section>;
}
