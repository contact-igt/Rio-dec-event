"use client";

import Image from "next/image";
import { useState, type KeyboardEvent } from "react";
import { competition, prizes, weeks, winners } from "./content";

export function WeeklyWinners() {
  const [active, setActive] = useState(0);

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
        <h2 id="winners-heading">Meet Our Weekly Winners</h2>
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
            <h3>{week} results</h3>
            {winners[index]?.length ? (
              <div className="winner-grid">
                {prizes.map(({ label: prize }) => {
                  const winner = winners[index].find((entry) => entry.prize === prize);
                  if (!winner) return null;
                  return (
                    <article key={prize} className="winner-card">
                      <Image unoptimized src={winner.photo} alt={`Winning Kolam by ${winner.name}`} width={420} height={300} />
                      <h4>{prize} · {winner.name}</h4>
                      <p>{winner.participantId} · {winner.locality}</p>
                    </article>
                  );
                })}
              </div>
            ) : <p>{competition.winnerNote}</p>}
          </div>
        ))}
      </div>
    </section>
  );
}
