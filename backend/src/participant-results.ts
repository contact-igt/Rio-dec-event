import { Router, json, type Response } from "express";
import { Prisma, type PrismaClient } from "./generated/prisma/client.js";
import { normalizePrivateDemoMobile } from "./registration.js";
import { eventPolicy, publishedResults } from "./event-results.js";
import { certificateOnHold, winnerCertificate } from "./winner-certificate.js";
import { publicClientResults } from "./client-workflow.js";
import { shortSubmissionId } from "./submission-reference.js";
import { finalRoundEligible, istEntryDate, openCompetitionEntry } from "./competition-entry.js";
import { competitionIdPattern } from "./competition-identity.js";

type LookupFailure = "PARTICIPANT_INPUT_INVALID" | "PARTICIPANT_ID_UNKNOWN" | "PARTICIPANT_MOBILE_MISMATCH" |
  "PARTICIPANT_COMPETITION_UNAVAILABLE" | "PARTICIPANT_NOT_MATCHED" | "PARTICIPANT_REQUEST_INVALID" | "PARTICIPANT_DATABASE_FAILED";

// Codes only. Registration IDs, mobile numbers and database messages must never reach the logs.
function logLookupFailure(code: LookupFailure, status: number, detail?: unknown) {
  const reason = typeof detail === "string" && /^[A-Z0-9_]{1,32}$/.test(detail) ? ` detail=${detail}` : "";
  console.warn(`RIO participant updates failed: code=${code} status=${status}${reason}`);
}

function notMatched(response: Response, code: LookupFailure) {
  logLookupFailure(code, 401);
  // Every mismatch gets one public response, so callers cannot learn which Registration IDs exist.
  return response.status(401).json({ code: "PARTICIPANT_NOT_MATCHED" });
}

// Always runs the same single query, so response time does not separate an unknown ID from a wrong mobile.
async function unmatchedReason(db: PrismaClient, reference: string, phone: string): Promise<LookupFailure> {
  try {
    const [found] = await db.$queryRaw<{ known: boolean; matched: boolean }[]>`
      SELECT count(*)>0 AS known,coalesce(bool_or(whatsapp=${phone}),false) AS matched FROM public.participants
      WHERE public_id=${reference} OR legacy_public_id=${reference}`;
    return found.matched ? "PARTICIPANT_COMPETITION_UNAVAILABLE" : found.known ? "PARTICIPANT_MOBILE_MISMATCH" : "PARTICIPANT_ID_UNKNOWN";
  } catch {
    // Diagnostics must not change the participant's response.
    return "PARTICIPANT_NOT_MATCHED";
  }
}

export function participantResults(db: PrismaClient, indianMobiles: boolean, policy = eventPolicy(), demo = false, clientWorkflow = false,
  weeklyScoring = false, reusable = false, official = false) {
  const router = Router();
  router.post(["/updates", "/certificate"], json({ limit: "1kb", inflate: false }), async (request, response) => {
    const phone = normalizePrivateDemoMobile(request.body?.whatsapp, indianMobiles);
    const reference = request.body?.publicId;
    if (!phone || typeof reference !== "string" || !/^RIO(?:\d{3,19}|-[a-f0-9-]{36})$/.test(reference)) return notMatched(response, "PARTICIPANT_INPUT_INVALID");
    const competitionId: unknown = request.body?.competitionId;
    if (competitionId !== undefined) {
      if (!clientWorkflow || typeof competitionId !== "string" || !competitionIdPattern.test(competitionId) ||
          request.path !== "/certificate" || request.body?.week !== "FINAL" || policy.certificates !== "winners" ||
          certificateOnHold(competitionId)) return response.sendStatus(404);
      const [award] = await db.$queryRaw<{ competitionName: string; participantName: string; publicId: string; position: number }[]>`
        SELECT v.competition_name AS "competitionName",p.name AS "participantName",p.public_id AS "publicId",a.position
        FROM public.competitions c
        JOIN LATERAL (
          SELECT version,competition_name FROM public.competition_final_publications
          WHERE competition_id=c.id ORDER BY version DESC LIMIT 1
        ) v ON true
        JOIN public.competition_final_awards a ON a.competition_id=c.id AND a.publication_version=v.version
        JOIN public.participants p ON p.id=a.participant_id AND p.competition_id=c.id
        WHERE c.id=${competitionId}::uuid AND c.status<>'DRAFT' AND p.whatsapp=${phone}
          AND (p.public_id=${reference} OR p.legacy_public_id=${reference})`;
      if (!award) return response.sendStatus(404);
      const { certificateId, bytes } = await winnerCertificate(award.participantName,award.publicId,"FINAL",award.position,demo,
        { id:competitionId.toLowerCase(),name:award.competitionName });
      return response.type("application/pdf").attachment(`${certificateId}.pdf`).send(Buffer.from(bytes));
    }
    if (reusable && request.path === "/updates") {
      const owned = await db.$transaction(async (tx) => {
        const [registration] = await tx.$queryRaw<{ id: string; competitionId: string; publicId: string; revised: boolean }[]>`
          SELECT p.id,p.competition_id AS "competitionId",p.public_id AS "publicId",c.revised_workflow AS revised
          FROM public.participants p JOIN public.competitions c ON c.id=p.competition_id AND c.status<>'DRAFT'
          WHERE p.whatsapp=${phone} AND (p.public_id=${reference} OR p.legacy_public_id=${reference})`;
        if (!registration) return;
        const { id, competitionId, publicId } = registration;
        const rows = await tx.$queryRaw<{ slot: number; reference: string; week: number; final: boolean; submittedAt?: Date; closed: boolean; published: boolean;
          entries: { participantId: string; submissionId: string }[] | null }[]>`
          SELECT s.slot,s.public_id AS reference,r.number AS week,r.exclusive_final AS final,
            ${registration.revised ? Prisma.sql`s.submitted_at` : Prisma.sql`NULL::timestamptz`} AS "submittedAt",(r.status='CLOSED' OR r.closes_at<=now()) AS closed,
            (v.entries IS NOT NULL) AS published,v.entries
          FROM public.submissions s JOIN public.rounds r ON r.id=s.round_id AND r.competition_id=s.competition_id
          LEFT JOIN LATERAL (SELECT entries FROM public.scored_shortlist_versions
            WHERE round_id=r.id AND state='PUBLISHED' ORDER BY version DESC LIMIT 1) v ON true
          WHERE s.participant_id=${id}::uuid AND s.competition_id=${competitionId}::uuid AND s.status='SUBMITTED'
          ORDER BY r.number,s.slot`;
        const [final] = await tx.$queryRaw<{ position: number | null; prizeTitle: string | null }[]>`
          SELECT a.position,a.prize_title AS "prizeTitle" FROM public.competition_final_publications v
          LEFT JOIN public.competition_final_awards a ON a.competition_id=v.competition_id AND a.publication_version=v.version
            AND a.participant_id=${id}::uuid
          WHERE v.competition_id=${competitionId}::uuid ORDER BY v.version DESC LIMIT 1`;
        const entries = rows.map((row) => {
          const submissionId = shortSubmissionId(publicId,row.week,row.slot) ?? row.reference;
          return { week:row.week, submissionId, ...(registration.revised ? { final:row.final, submittedOn:row.submittedAt ? istEntryDate(+row.submittedAt) : undefined } : {}), underReview:!row.published && row.closed,
            status:!row.published ? "PENDING" : row.entries?.some((item) => item.participantId === publicId &&
              item.submissionId === submissionId) ? "SHORTLISTED" : "NOT_SHORTLISTED" };
        });
        const finalEligible = registration.revised && await finalRoundEligible(tx, competitionId, publicId);
        const open = finalEligible ? await openCompetitionEntry(tx, Date.now()) : undefined;
        const finalSubmissionOpen = Boolean(open?.final && open.competitionId === competitionId);
        const finalEntryKey = open?.finalEntryPolicy === "ONCE" ? "FINAL" : istEntryDate(Date.now());
        const usedFinalAllowance = finalSubmissionOpen && Boolean(await tx.submission.count({
          where: { competitionId,participantId:id,entryKey:finalEntryKey,status:"SUBMITTED" },
        }));
        const [finalShortlist] = registration.revised ? await tx.$queryRaw<{ shortlisted: boolean }[]>`
          SELECT (v.entries @> jsonb_build_array(jsonb_build_object('participantId',${publicId}::text))) AS shortlisted
          FROM public.rounds r JOIN public.scored_shortlist_versions v ON v.round_id=r.id
          WHERE r.competition_id=${competitionId}::uuid AND r.exclusive_final AND v.state='PUBLISHED'
          ORDER BY v.version DESC LIMIT 1` : [];
        return { competitionId,registered:true,submissions:entries.length,entries,weeks:[],
          ...(registration.revised ? { finalRound:{ eligible:finalEligible,submissionOpen:finalSubmissionOpen,
            canSubmit:finalSubmissionOpen && !usedFinalAllowance,published:Boolean(finalShortlist),shortlisted:finalShortlist?.shortlisted ?? false } } : {}),
          final:{ published:Boolean(final),place:final?.position ?? 0,prizeTitle:final?.prizeTitle ?? null,
            certificate:Boolean(final?.position) && policy.certificates === "winners" && !certificateOnHold(competitionId) } };
      }, { isolationLevel:"RepeatableRead" });
      if (owned) return response.json(owned);
    }
    if (official) return notMatched(response, await unmatchedReason(db, reference, phone));
    const participant = await db.participant.findFirst({ where: { whatsapp: phone, ...(reusable ? { competitionId:null } : {}),
      OR: [{ publicId: reference }, { legacyPublicId: reference }] },
      select: { id: true, publicId: true, name: true } });
    if (!participant) return notMatched(response, await unmatchedReason(db, reference, phone));
    if (clientWorkflow && weeklyScoring) {
      const publicState = await publicClientResults(db,true,reusable);
      const place = publicState.winners.findIndex(({ participantId }) => participantId === participant.publicId) + 1;
      const final = { published: publicState.winners.length > 0, place, certificate: place > 0 && policy.certificates === "winners" };
      if (request.path === "/certificate") {
        if (request.body?.week !== "FINAL" || !final.certificate) return response.sendStatus(404);
        const { certificateId, bytes } = await winnerCertificate(participant.name, participant.publicId, "FINAL", place, demo);
        return response.type("application/pdf").attachment(`${certificateId}.pdf`).send(Buffer.from(bytes));
      }
      const rows = await db.submission.findMany({ where: { participantId: participant.id, status: "SUBMITTED" },
        select: { slot: true, publicId: true, round: { select: { number: true, status: true, closesAt: true } } },
        orderBy: [{ round: { number: "asc" } }, { slot: "asc" }] });
      const entries = rows.map(({ slot, publicId, round }) => {
        const submissionId = shortSubmissionId(participant.publicId,round.number,slot) ?? publicId;
        const result = publicState.weeks.find(({ week }) => week === round.number);
        const underReview = !result?.publishedAt && (round.status === "CLOSED" || Date.now() >= +round.closesAt);
        return { submissionId, week:round.number, underReview, status: !result?.publishedAt ? "PENDING" :
          result.entries.some((item) => item.submissionId === submissionId && item.participantId === participant.publicId) ? "SHORTLISTED" : "NOT_SHORTLISTED" };
      });
      return response.json({ registered:true, submissions:rows.length, entries, weeks:[], final });
    }
    const submissions = await db.submission.count({ where: { participantId: participant.id, status: "SUBMITTED" } });
    const results = await publishedResults(db);
    const weeks = results.map(({ week, winners }) => {
      const place = winners.findIndex(({ participantId }) => participantId === participant.publicId) + 1;
      const certificate = policy.certificates === "winners" && place > 0;
      return { week, place, certificate };
    });
    if (clientWorkflow) {
      const publicState = await publicClientResults(db,weeklyScoring,reusable);
      const shortlisted = publicState.weeks.map(({ week, publishedAt, entries }) => ({ week, published: Boolean(publishedAt),
        entries: entries.filter(({ participantId }) => participantId === participant.publicId).map(({ submissionId }) => submissionId) }));
      const place = publicState.winners.findIndex(({ participantId }) => participantId === participant.publicId) + 1;
      const final = { published: publicState.winners.length > 0, place, certificate: place > 0 && policy.certificates === "winners" };
      if (request.path === "/updates") return response.json({ registered: true, submissions, weeks, shortlisted, final });
      if (request.body?.week === "FINAL") {
        if (!final.certificate) return response.sendStatus(404);
        const { certificateId, bytes } = await winnerCertificate(participant.name, participant.publicId, "FINAL", place, demo);
        return response.type("application/pdf").attachment(`${certificateId}.pdf`).send(Buffer.from(bytes));
      }
    }
    if (request.path === "/updates") return response.json({ registered: true, submissions, weeks });
    const week = weeks.find((entry) => entry.week === request.body?.week && entry.certificate);
    if (!week) return response.sendStatus(404);
    const { certificateId, bytes } = await winnerCertificate(participant.name, participant.publicId, week.week, week.place, demo);
    response.type("application/pdf").attachment(`${certificateId}.pdf`).send(Buffer.from(bytes));
  });
  router.use(((error, _request, response, _next) => {
    // Body parsing errors carry an HTTP status. Everything else raised here comes from the results queries.
    if (error?.status >= 400 && error.status < 500) logLookupFailure("PARTICIPANT_REQUEST_INVALID", 503);
    else logLookupFailure("PARTICIPANT_DATABASE_FAILED", 503, error?.code);
    response.status(503).json({ code: "PARTICIPANT_RESULTS_UNAVAILABLE" });
  }) satisfies import("express").ErrorRequestHandler);
  return router;
}
