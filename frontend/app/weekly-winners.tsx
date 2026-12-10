"use client";

import { useEffect, useState, type KeyboardEvent } from "react";
import { competition, prizes, weeks } from "./content";

type PublishedWeek = { week: number; demo?: boolean; winners: { participantId: string; place: number }[] };

export function WeeklyWinners() {
  const [active, setActive] = useState(0);
  const [results, setResults] = useState<PublishedWeek[]>([]);
  const [loading, setLoading] = useState(process.env.NEXT_PUBLIC_RIO_HOSTED_DEMO === "true");
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_RIO_HOSTED_DEMO !== "true") return;
    const controller = new AbortController();
    void fetch("/api/event/winners", { signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error("Results unavailable");
      setResults(await response.json());
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [retry]);

  function moveTab(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number;
    switch (event.key) {
      case "ArrowLeft": next = (index + weeks.length - 1) % weeks.length; break;
      case "ArrowRight": next = (index + 1) % weeks.length; break;
      case "Home": next = 0; break;
      case "End": next = weeks.length - 1; break;
      default: return;
    }
    event.preventDefault();
    setActive(next);
    document.getElementById(`week-tab-${next}`)?.focus();
  }

  return (
    <section className="winners-section" id="winners" aria-labelledby="winners-heading">
      <div>
        <h2 id="winners-heading">Published Competition Results</h2>
        <div className="tabs" role="tablist" aria-label="Competition weeks">
          {weeks.map((week, index) => (
            <button key={week} type="button" role="tab" id={`week-tab-${index}`} aria-selected={active === index}
              aria-controls={`week-panel-${index}`} tabIndex={active === index ? 0 : -1}
              onClick={() => setActive(index)} onKeyDown={(event) => moveTab(event, index)}>{week}</button>
          ))}
        </div>
        {weeks.map((week, index) => (
          <div key={week} className="winner-panel" role="tabpanel" id={`week-panel-${index}`}
            aria-labelledby={`week-tab-${index}`} tabIndex={0} hidden={active !== index}>
            <h3>{week} {results.find((round) => round.week === index + 1)?.demo ? "demo results" : "results"}</h3>
            {results.some((round) => round.week === index + 1 && round.winners.length) ? (
              <div className="winner-grid">
                {results.find((round) => round.week === index + 1)?.winners.map(({ place, participantId }) =>
                  <article key={participantId} className="winner-card">
                    <h4>{prizes[place - 1]?.label ?? `Place ${place}`}</h4><p>Registration ID {participantId}</p>
                  </article>
                )}
              </div>
            ) : loading ? <p role="status">Loading weekly results…</p> : failed ? <p role="status">
              Results are temporarily unavailable. <button type="button" className="button" onClick={() => {
                setFailed(false); setLoading(true); setRetry((value) => value + 1);
              }}>Try again</button>
            </p> : <p>{competition.winnerNote}</p>}
          </div>
        ))}
      </div>
    </section>
  );
}
