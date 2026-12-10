"use client";

import { useEffect, useState, type KeyboardEvent } from "react";
import { prizes, weeks } from "./content";

type PublishedEntry = { participantId: string; submissionId: string };
type PublishedWeek = { week: number; publishedAt: string | null; entries: PublishedEntry[] };
type WorkflowResults = { active: boolean; demo: boolean; weeks: PublishedWeek[]; winners: PublishedEntry[]; prizes: string[] };

export function WeeklyWinners() {
  const hosted = process.env.NEXT_PUBLIC_RIO_HOSTED_DEMO === "true";
  const [workflow, setWorkflow] = useState<WorkflowResults>();
  const [selected, setSelected] = useState<number>();
  const [loading, setLoading] = useState(hosted);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!hosted) return;
    const controller = new AbortController();
    let request = 0;
    async function refresh() {
      const current = ++request;
      try {
        const response = await fetch("/api/event/winners?workflow=1", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("Results unavailable");
        const result = await response.json() as WorkflowResults;
        if (!controller.signal.aborted && current === request) {
          setWorkflow(result.active ? result : undefined);
          setFailed(false);
        }
      } catch {
        if (!controller.signal.aborted && current === request) setFailed(true);
      } finally {
        if (!controller.signal.aborted && current === request) setLoading(false);
      }
    }
    void refresh();
    const interval = window.setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, 30_000);
    window.addEventListener("focus", refresh);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
    };
  }, [hosted, retry]);

  const rounds: PublishedWeek[] = workflow?.weeks.length ? workflow.weeks :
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
    {failed && <p role="status">Could not refresh results. <button type="button" className="text-button" onClick={() => setRetry((value) => value + 1)}>Try again</button></p>}
    <div className="tabs" role="tablist" aria-label="Shortlist weeks">{rounds.map(({ week }, index) =>
      <button key={week} type="button" role="tab" id={`shortlist-tab-${week}`} aria-controls={`shortlist-panel-${week}`}
        aria-selected={active.week === week} tabIndex={active.week === week ? 0 : -1}
        onClick={() => setSelected(week)} onKeyDown={(event) => moveTab(event,index)}>Week {week}</button>)}</div>
    {rounds.map(({ week,publishedAt,entries }) => <div className="winner-panel" key={week} role="tabpanel"
      id={`shortlist-panel-${week}`} aria-labelledby={`shortlist-tab-${week}`} tabIndex={0} hidden={active.week !== week}>
      <h3>Week {week} shortlist</h3>
      {loading ? <p role="status">Loading shortlist…</p> : !publishedAt ? <p>Shortlist pending publication.</p> : <>
        <p>{entries.length} shortlisted {entries.length === 1 ? "participant" : "participants"}</p>
        <ul className="detail-list">{entries.map(({ participantId, submissionId }) => <li key={submissionId}>Registration ID {participantId}</li>)}</ul>
      </>}
    </div>)}
    <section className="band" aria-labelledby="final-winners-heading">
      <h2 id="final-winners-heading">Final Winners</h2>
      {workflow?.winners.length ? <ol className="winner-grid">{workflow.winners.map(({ participantId }, index) =>
        <li className="winner-card" key={participantId}><h3>{prizes[index]?.label ?? `Prize ${index + 1}`}</h3>
          <p>Registration ID {participantId}</p>{workflow.prizes[index] && <p>{workflow.prizes[index]}</p>}</li>)}</ol> :
        <p>Final winners are pending publication.</p>}
    </section>
  </section>;
}
