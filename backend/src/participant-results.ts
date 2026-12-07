import { Router, json } from "express";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { PrismaClient } from "./generated/prisma/client.js";
import { normalizePrivateDemoMobile } from "./registration.js";
import { eventPolicy, publishedResults } from "./event-results.js";

export function participantResults(db: PrismaClient, indianMobiles: boolean, policy = eventPolicy()) {
  const router = Router();
  router.post(["/updates", "/certificate"], json({ limit: "1kb", inflate: false }), async (request, response) => {
    const phone = normalizePrivateDemoMobile(request.body?.whatsapp, indianMobiles);
    const reference = request.body?.publicId;
    if (!phone || typeof reference !== "string" || !/^RIO(?:\d{3,19}|-[a-f0-9-]{36})$/.test(reference)) return response.sendStatus(401);
    const participant = await db.participant.findFirst({ where: { whatsapp: phone, OR: [{ publicId: reference }, { legacyPublicId: reference }] },
      select: { id: true, publicId: true } });
    if (!participant) return response.sendStatus(401);
    const submitted = await db.submission.findMany({ where: { participantId: participant.id, status: "SUBMITTED" },
      select: { roundId: true } });
    const results = await publishedResults(db);
    const weeks = results.map(({ week, roundId, winners }) => {
      const place = winners.findIndex(({ participantId }) => participantId === participant.publicId) + 1;
      const certificate = policy.certificates === "winners" ? place > 0
        : policy.certificates === "submitted" && submitted.some((entry) => entry.roundId === roundId);
      return { week, place, certificate };
    });
    if (request.path === "/updates") return response.json({ registered: true, submissions: submitted.length, weeks });
    const week = weeks.find((entry) => entry.week === request.body?.week && entry.certificate);
    if (!week) return response.sendStatus(404);
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([595, 420]);
    const navy = rgb(0.09, 0.13, 0.29);
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const regular = await pdf.embedFont(StandardFonts.Helvetica);
    page.drawRectangle({ x: 30, y: 30, width: 535, height: 360, borderWidth: 2, borderColor: navy });
    page.drawText("RIO Margazhi Kolam Competition", { x: 62, y: 305, size: 24, font: bold, color: navy });
    page.drawText(week.place ? "Certificate of recognition" : "Certificate of participation", { x: 62, y: 245, size: 21, font: regular, color: navy });
    page.drawText(`Registration ID: ${participant.publicId}`, { x: 62, y: 178, size: 16, font: regular });
    page.drawText(`Week ${week.week}${week.place ? ` | Place ${week.place}` : ""}`, { x: 62, y: 145, size: 16, font: regular });
    response.type("application/pdf").attachment(`RIO-certificate-week-${week.week}.pdf`).send(Buffer.from(await pdf.save()));
  });
  return router;
}
