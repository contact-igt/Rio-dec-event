import express, { type ErrorRequestHandler, type RequestHandler } from "express";
import { Prisma, type PrismaClient } from "./generated/prisma/client.js";
import { hasManagedCompetition, lockCompetitionEntry, openCompetitionEntry, sameCompetitionRound } from "./competition-entry.js";
import { competitionIdPattern } from "./competition-identity.js";
import { issueShortCode } from "./short-returning-code.js";

export type Participants = Pick<PrismaClient["participant"], "create" | "findFirst">;
type SyntheticFixtureCheck = (fields: {
  name: string;
  relationName: string;
  age: number;
  whatsapp: string;
  email: string;
  locality: string;
  address: string;
}) => boolean;
type PrivateRegistrationPolicy = {
  requireActiveWindow: RequestHandler;
  allowFixture: SyntheticFixtureCheck;
  clientWorkflow?: boolean;
  scopedRegistration?: { db: PrismaClient; official?: boolean; shortCodeKey?: Buffer; now: () => number; deadline(db:Prisma.TransactionClient): Promise<number> };
};

const textFields = {
  fullName: ["Full name", 120],
  relation: ["Father's or husband's name", 120],
  locality: ["Locality", 120],
  address: ["Full address", 500],
} as const;
// Cached forms may send the retired Instagram URL. Accept the field without reading or storing it.
const requestFields = new Set([...Object.keys(textFields), "age", "whatsapp", "email", "accepted", "eligible", "instagramConfirmed", "instagramProfileUrl", "photoUsageConsent"]);

export function normalizeWhatsApp(value: unknown) {
  if (typeof value !== "string" || value.length > 40) return null;
  const digits = value.trim().replace(/[\s()-]/g, "");
  const international = /^\d{10}$/.test(digits) ? `+91${digits}` : digits;
  return /^\+[1-9]\d{7,14}$/.test(international) ? international : null;
}

export function normalizePrivateDemoMobile(value: unknown, indianMobiles: boolean) {
  const normalized = normalizeWhatsApp(value);
  const pattern = indianMobiles ? /^\+91[6-9]\d{9}$/ : /^\+120255501\d{2}$/;
  return normalized && pattern.test(normalized) ? normalized : null;
}

export function registrationRouter(
  origin: string,
  participants?: Participants,
  privatePolicy?: PrivateRegistrationPolicy,
) {
  const router = express.Router();
  let windowStart = 0;
  let attempts = 0;

  router.post("/", (request, response, next) => {
    response.set("Cache-Control", "no-store");
    if (request.get("Origin") !== origin) {
      const message = privatePolicy ? "Origin is not allowed." : "Registration is only available from the local form.";
      response.status(403).json({ code: "ORIGIN_NOT_ALLOWED", message });
      return;
    }

    const now = Date.now();
    if (now - windowStart >= 60_000) {
      windowStart = now;
      attempts = 0;
    }
    if (++attempts > 30) {
      response.set("Retry-After", String(Math.ceil((60_000 - (now - windowStart)) / 1000)));
      response.status(429).json({ code: "RATE_LIMITED", message: "Too many attempts. Please wait a minute and try again." });
      return;
    }
    if (!request.is("application/json")) {
      response.status(415).json({ code: "JSON_REQUIRED", message: "Send the registration details as JSON." });
      return;
    }
    next();
  }, express.json({ limit: "8kb", inflate: false }), ...(privatePolicy ? [privatePolicy.requireActiveWindow] : []),
  async (request, response) => {
    const body: unknown = request.body;
    if (!body || typeof body !== "object" || Array.isArray(body) ||
        Object.keys(body).some((key) => !requestFields.has(key))) {
      response.status(400).json({ code: "INVALID_REQUEST", message: "The registration request is invalid." });
      return;
    }

    const input = body as Record<string, unknown>;
    const fields: Record<string, string> = {};
    function requiredText(field: keyof typeof textFields) {
      const [label, limit] = textFields[field];
      const raw = input[field];
      const value = typeof raw === "string" ? raw.trim().normalize("NFC") : "";
      if (!value || value.length > limit || value.includes("\0")) {
        fields[field] = `Enter ${label.toLowerCase()} (up to ${limit} characters).`;
      }
      return value;
    }

    const name = requiredText("fullName");
    // The retained historical column is NOT NULL. Older clients may still send a value.
    const relationName = typeof input.relation === "string" ? input.relation.trim().normalize("NFC") : "";
    if ((input.relation != null && typeof input.relation !== "string") || relationName.length > 120 || relationName.includes("\0")) {
      fields.relation = "Enter a valid father's or husband's name or leave it blank (up to 120 characters).";
    }
    const locality = requiredText("locality");
    const address = requiredText("address");
    const age = input.age;
    const validAge = typeof age === "number" && Number.isInteger(age) && age >= 18 && age <= 60;
    if (!validAge) fields.age = "Enter a whole-number age from 18 to 60.";
    const whatsapp = normalizeWhatsApp(input.whatsapp);
    if (!whatsapp) fields.whatsapp = "Enter a 10-digit Indian number or an international number with its + country code.";
    const email = typeof input.email === "string" ? input.email.trim() : "";
    if ((input.email !== undefined && input.email !== null && typeof input.email !== "string") ||
        (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.includes("\0")))) {
      fields.email = "Enter a valid email address or leave it blank.";
    }
    if (input.accepted !== true) fields.accepted = "Accept the competition rules and consent to saving these details.";
    if (input.eligible !== true) fields.eligible = "Confirm you meet the women-only eligibility requirement.";
    if (privatePolicy?.clientWorkflow && input.instagramConfirmed !== true) fields.instagramConfirmed = "Confirm that you follow RIO Hospital on Instagram.";
    if (input.photoUsageConsent !== undefined && typeof input.photoUsageConsent !== "boolean") fields.photoUsageConsent = "Select a valid photo consent choice.";

    if (Object.keys(fields).length || !validAge || !whatsapp) {
      response.status(422).json({ code: "INVALID_FIELDS", message: "Check your registration details.", fields });
      return;
    }

    const details = { name, relationName, age, whatsapp, email, locality, address };
    if (privatePolicy && !privatePolicy.allowFixture(details)) {
      response.status(422).json({ code: "SYNTHETIC_FIXTURE_REQUIRED", message: "Use an approved synthetic test fixture." });
      return;
    }

    if (participants) {
      const scoped = privatePolicy?.scopedRegistration;
      const competitionId = request.get("X-RIO-Competition");
      const roundId = request.get("X-RIO-Round");
      if (scoped?.official) {
        const acceptsShortCode = request.get("X-RIO-Short-Code") === "1";
        if (acceptsShortCode && !scoped.shortCodeKey) {
          return response.status(503).json({ code: "REGISTRATION_UNAVAILABLE", message: "Registration is temporarily unavailable. Please try again." });
        }
        // Cached forms only understand long receipts. Require a refresh before creating a participant.
        if (!acceptsShortCode && scoped.shortCodeKey) {
          return response.status(409).json({ code: "REGISTRATION_REFRESH_REQUIRED" });
        }
      }
      if (scoped && (competitionId !== undefined || roundId !== undefined) &&
          (!competitionIdPattern.test(competitionId ?? "") || !competitionIdPattern.test(roundId ?? ""))) {
        response.status(409).json({ code:"ROUND_CLOSED", message:"The competition or round changed. Refresh the form and try again." });
        return;
      }
      try {
        const now = new Date(scoped?.now() ?? Date.now());
        const args = {
          data: { ...details, email: email || null, consentAt: now, ...(privatePolicy?.clientWorkflow ? {
            instagramConfirmedAt: now, photoUsageConsent: input.photoUsageConsent === true, photoUsageRecordedAt: now,
          } : {}) },
          select: { publicId: true as const },
        };
        const created = scoped ? await scoped.db.$transaction(async (tx) => {
          await lockCompetitionEntry(tx);
          if (scoped.now() >= await scoped.deadline(tx)) return;
          if (competitionId && roundId) {
            const current = await openCompetitionEntry(tx,scoped.now());
            if (current?.final || !sameCompetitionRound(current,{ competitionId,id:roundId })) return;
          } else if (scoped.official || await hasManagedCompetition(tx)) return;
          if (scoped.official && scoped.shortCodeKey) {
            const participant = await tx.participant.create({ ...args, data: { ...args.data, competitionId },
              select: { id: true, publicId: true } });
            return { publicId: participant.publicId, returningCode: await issueShortCode(tx, scoped.shortCodeKey, participant.id) };
          }
          return tx.participant.create({ ...args,data:{ ...args.data,competitionId } });
        }) : await participants.create(args);
        if (!created) {
          response.status(409).json({ code:"ROUND_CLOSED", message:"The competition or round changed. Refresh the form and try again." });
          return;
        }
        response.status(201).json({ publicId: created.publicId, ...("returningCode" in created && typeof created.returningCode === "string" ? { returningCode: created.returningCode } : {}) });
        return;
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          const duplicate = await participants.findFirst({ where: { whatsapp, ...(scoped ? { competitionId:competitionId ?? null } : {}) },
            select: { id: true } }).catch(() => null);
          if (duplicate) {
            response.status(409).json({
              code: "ALREADY_REGISTERED",
              message: "A registration already exists for this WhatsApp number. Returning-participant verification is not available yet.",
            });
            return;
          }
        }
      }
    }
    response.status(503).json({ code: "REGISTRATION_UNAVAILABLE", message: "Registration is temporarily unavailable. Please try again." });
  });

  const handleRequestError: ErrorRequestHandler = (error, _request, response, _next) => {
    const status = error.status === 413 || error.status === 415 ? error.status : 400;
    response.status(status).json({ code: "INVALID_REQUEST", message: "Send a valid registration JSON request under 8 KB." });
  };
  router.use(handleRequestError);
  return router;
}
