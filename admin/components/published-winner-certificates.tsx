"use client";

import { Copy, Download, MessageCircle, Trophy, UserRound } from "lucide-react";
import { useState } from "react";
import { adminAsset } from "../lib/api";
import { formatJudgingScore } from "../lib/judging-scale";
import { DataState, useAdminData } from "./live";
import { ParticipantDetails } from "./participant-details";
import { Status } from "./ui";

type WinnerReference = { participantId: string; submissionId: string };
type Winner = WinnerReference & { position: number; version?: number; name?: string; week?: number; score?: number | null; whatsapp?: string; locality?: string };

export function prizePosition(position: number) {
  return ["First Prize", "Second Prize", "Third Prize"][position - 1] ?? `Prize ${position}`;
}

function whatsappDigits(value: string) {
  const compact = value.trim().replace(/[\s()-]/g, "");
  if (/^[6-9]\d{9}$/.test(compact)) return "91" + compact;
  return /^\+[1-9]\d{7,14}$/.test(compact) ? compact.slice(1) : undefined;
}

export function PublishedWinnerCertificates({ competitionId, published }: { competitionId?: string; published: WinnerReference[] }) {
  const root = competitionId ? `/competitions/${encodeURIComponent(competitionId)}/history` : "";
  const { data, error, refresh } = useAdminData<{ rows: Winner[] }>(root ? root + "/awards?contact=1" : null);
  const [selected, setSelected] = useState<Winner>();
  const [copyStatus, setCopyStatus] = useState<{ registrationId: string; message: string }>();

  async function copyNumber(winner: Winner) {
    if (!winner.whatsapp) return;
    try {
      await navigator.clipboard.writeText(winner.whatsapp);
      setCopyStatus({ registrationId: winner.participantId, message: "Number copied." });
    } catch {
      setCopyStatus({ registrationId: winner.participantId, message: "Copy unavailable. Select and copy the number manually." });
    }
  }

  const winners = root ? data?.rows : published.map((winner, index): Winner => ({ ...winner, position: index + 1 }));
  return <section className="panel inset published-certificates" aria-labelledby="winner-certificates-heading">
    <h2 id="winner-certificates-heading">Published Winner Certificates</h2>
    {!winners ? <DataState error={error} retry={refresh} /> : !winners.length ? <p>No published certificates are available.</p> :
      <div className="winner-certificate-grid">
        {winners.map((winner) => {
          const number = winner.whatsapp ? whatsappDigits(winner.whatsapp) : undefined;
          const name = winner.name ?? winner.participantId;
          return <article className="winner-certificate" data-place={winner.position} key={winner.position}>
            <div className="winner-certificate-heading">
              <span className="winner-trophy"><Trophy size={20} aria-hidden /></span>
              <div><p>{prizePosition(winner.position)}</p><h3>{name}</h3></div>
              <Status value="Published" />
            </div>
            <dl className="detail-grid winner-certificate-details">
              <div><dt>Registration ID</dt><dd>{winner.participantId}</dd></div>
              <div><dt>Winning submission</dt><dd>{winner.submissionId}</dd></div>
              <div><dt>Winning week</dt><dd>{winner.week ? `Week ${winner.week}` : "—"}</dd></div>
              <div><dt>Final weighted score</dt><dd>{winner.score == null ? "—" : formatJudgingScore(winner.score)}</dd></div>
              {winner.whatsapp && <div><dt>Registered WhatsApp</dt><dd>{winner.whatsapp}</dd></div>}
              {winner.locality && <div><dt>Locality</dt><dd>{winner.locality}</dd></div>}
            </dl>
            <div className="winner-certificate-actions">
              <a className="button button--primary" href={adminAsset(`${root}/workflow/final/certificate/${winner.position}${winner.version ? `?publication=${winner.version}` : ""}`, null)}>
                <Download size={16} aria-hidden /> Download Certificate
              </a>
              <div className="winner-contact-actions">
                {number && <a className="button button--secondary" href={`https://wa.me/${number}`} target="_blank" rel="noopener noreferrer">
                  <MessageCircle size={15} aria-hidden /> WhatsApp
                </a>}
                {winner.whatsapp && <button type="button" className="button button--secondary" onClick={() => void copyNumber(winner)}>
                  <Copy size={15} aria-hidden /> Copy Number
                </button>}
                <button type="button" className="button button--secondary" onClick={() => setSelected(winner)}>
                  <UserRound size={15} aria-hidden /> View Details
                </button>
              </div>
              {copyStatus?.registrationId === winner.participantId && <p role="status">{copyStatus.message}</p>}
            </div>
          </article>;
        })}
      </div>}
    {selected && <ParticipantDetails key={selected.participantId} person={{ publicId:selected.participantId,name:selected.name ?? selected.participantId }}
      root={root} onClose={() => setSelected(undefined)} entryHref={competitionId ? (id) =>
        `/gallery/${encodeURIComponent(id)}?history=${encodeURIComponent(competitionId)}&tab=winners` : undefined} />}
  </section>;
}
