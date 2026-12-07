import { Router, json } from "express";
import type { PrismaClient } from "./generated/prisma/client.js";
import { normalizePrivateDemoMobile } from "./registration.js";
import { eventPolicy, publishedResults } from "./event-results.js";
import { winnerCertificate } from "./winner-certificate.js";

export function participantResults(db: PrismaClient, indianMobiles: boolean, policy = eventPolicy(), demo = false) {
  const router = Router();
  router.post(["/updates", "/certificate"], json({ limit: "1kb", inflate: false }), async (request, response) => {
    const phone = normalizePrivateDemoMobile(request.body?.whatsapp, indianMobiles);
    const reference = request.body?.publicId;
    if (!phone || typeof reference !== "string" || !/^RIO(?:\d{3,19}|-[a-f0-9-]{36})$/.test(reference)) return response.sendStatus(401);
    const participant = await db.participant.findFirst({ where: { whatsapp: phone, OR: [{ publicId: reference }, { legacyPublicId: reference }] },
      select: { id: true, publicId: true, name: true } });
    if (!participant) return response.sendStatus(401);
    const submissions = await db.submission.count({ where: { participantId: participant.id, status: "SUBMITTED" } });
    const results = await publishedResults(db);
    const weeks = results.map(({ week, winners }) => {
      const place = winners.findIndex(({ participantId }) => participantId === participant.publicId) + 1;
      const certificate = policy.certificates === "winners" && place > 0;
      return { week, place, certificate };
    });
    if (request.path === "/updates") return response.json({ registered: true, submissions, weeks });
    const week = weeks.find((entry) => entry.week === request.body?.week && entry.certificate);
    if (!week) return response.sendStatus(404);
    const { certificateId, bytes } = await winnerCertificate(participant.name, participant.publicId, week.week, week.place, demo);
    response.type("application/pdf").attachment(`${certificateId}.pdf`).send(Buffer.from(bytes));
  });
  router.use(((_error, _request, response, _next) => {
    response.status(503).json({ code: "PARTICIPANT_RESULTS_UNAVAILABLE" });
  }) satisfies import("express").ErrorRequestHandler);
  return router;
}
