"use client";

import { useEffect, useState } from "react";
import { advanceCompetitionDraftKey, reconcileCompetitionPollFailure } from "../lib/competition-polling";

export type Sponsor = { name:string;logo:string;link?:string | null };
export type PublicCompetition = {
  active:boolean;demo?:boolean;reusable?:boolean;id?:string;name?:string;startsAt?:string;endsAt?:string;registrationOpen?:boolean;activeRound?:number;status?:string;
  revised?: boolean; finalSubmissionOpen?: boolean; finalOpensAt?: string; finalClosesAt?: string;
  finalShortlistAt?: string; finalShortlistSelectAt?: string; finalShortlistLimit?: number; resultsAt?: string;
  finalShortlist?: { publishedAt: string; entries: { participantId: string; submissionId: string }[] };
  winnerCount?:number;giftHamper?:string | null; sponsors?:Sponsor[];prizes:string[];
  prizeSettings?: { position:number;title?:string | null;details?:string | null }[];
  weeks:{ week:number;opensAt?:string;closesAt?:string;publishAfter?:string;limit?:number;publishedAt:string|null;entries:{ participantId:string;submissionId:string }[] }[];
  winners:{ participantId:string;name?:string;position?:number;prizeTitle?:string;prizeDetails?:string }[];
};

export function usePublicCompetition(enabled = true) {
  const hosted = enabled && process.env.NEXT_PUBLIC_RIO_HOSTED_DEMO==="true";
  const [state,setState] = useState<PublicCompetition>();
  const [draftKey,setDraftKey] = useState("owned");
  const [loading,setLoading] = useState(hosted);
  const [failed,setFailed] = useState(false);
  const [attempt,setAttempt] = useState(0);
  useEffect(() => {
    if (!hosted) return;
    const controller = new AbortController();
    const keyTracker = { key: "owned", initialIdentity: undefined as string | undefined };
    let count = 0;
    async function refresh() {
      const sequence = ++count;
      try {
        const result = await fetch("/api/event/winners?workflow=1",{ cache:"no-store",signal:controller.signal });
        if (!result.ok) throw new Error("Competition details unavailable");
        const next = await result.json() as PublicCompetition;
        if (!controller.signal.aborted && sequence===count) {
          setState(next);
          setDraftKey(advanceCompetitionDraftKey(keyTracker, next));
          setFailed(false);
        }
      } catch {
        if (!controller.signal.aborted && sequence===count) {
          setState((previous) => reconcileCompetitionPollFailure(previous));
          setFailed(true);
        }
      } finally {
        if (!controller.signal.aborted && sequence===count) setLoading(false);
      }
    }
    void refresh();
    const interval = window.setInterval(() => { if (document.visibilityState==="visible") void refresh(); },15000);
    window.addEventListener("focus",refresh);
    return () => { controller.abort();window.clearInterval(interval);window.removeEventListener("focus",refresh); };
  },[hosted,attempt]);
  return { state,draftKey,loading,failed,retry:() => setAttempt((previous) => previous+1) };
}

export const dateInIndia = (value:string) => new Intl.DateTimeFormat("en-IN",{
  dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Kolkata",
}).format(new Date(value))+" IST";
