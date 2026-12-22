"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { Bilingual, RegistrationText, tamilFields } from "./registration-copy";
import { TermsAndConditionsLink } from "./competition-rules";
import { competition, instagram, legalLinks, photoGuidelines, registrationFields } from "./content";
import { ReturningCodeRecovery } from "./returning-code-recovery";
import { ParticipantUpdates } from "./participant-updates";
import { useRegistrationDraft, type FieldName, type PhotoSelection } from "./registration-draft";
import { retryPhotoRequest } from "./photo-upload-retry";
import { adConsentUpdatedEvent, createLeadTracker, hasAdTrackingConsent, readAdConsent } from "../lib/meta-pixel";
import { applyAdConsentChoice } from "./meta-pixel";
import { writeThankYouConfirmation } from "../lib/thank-you-handoff";

const previousPhotoLimit = 5 * 1024 * 1024;
const revisedPhotoLimit = 20 * 1024 * 1024;
const participantIdPattern = /^RIO(?:00[1-9]|0[1-9][0-9]|[1-9][0-9]{2,18}|-[0-9a-f-]{36})$/;
type EntryContext = { competitionId: string; roundId: string };
const entryIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function completeReturningCode(value: string) {
  const [reference, proof, extra] = value.split(".");
  return extra === undefined && participantIdPattern.test(reference) && /^[a-zA-Z0-9_-]{43}$/.test(proof ?? "");
}

const profileFields = ["fullName", "locality", "address"] as const;
const weeklyLimitMessage = "Submission limit reached. Check the competition schedule.";
type FormIssues = Partial<Record<FieldName | "accepted" | "eligible" | "instagramConfirmed" | "returning-code" | "photo-1" | "photo-2", string>>;
type MissingProfile = { address: boolean; instagram: boolean; consent: boolean };

type RegistrationProfile = {
  values: Partial<Record<FieldName, string>>;
  accepted: boolean;
  eligible: boolean;
  instagramConfirmed: boolean;
  photoUsageConsent: boolean;
};

function readRegistrationProfile(form: HTMLFormElement): RegistrationProfile {
  const data = new FormData(form);
  const values = Object.fromEntries(Object.keys(registrationFields).map((field) => [field, String(data.get(field) ?? "")]));
  return {
    values,
    accepted: data.has("accepted"),
    eligible: data.has("eligible"),
    instagramConfirmed: data.has("instagramConfirmed"),
    photoUsageConsent: data.has("photoUsageConsent"),
  };
}

function profileIssues({ values, accepted, eligible }: RegistrationProfile) {
  const issues: FormIssues = {};
  for (const field of profileFields) {
    const value = values[field]?.trim().normalize("NFC") ?? "";
    const limit = field === "address" ? 500 : 120;
    const label = registrationFields[field].label.toLowerCase();
    if (!value) issues[field] = `Enter your ${label}.`;
    else if (value.length > limit || value.includes("\0")) issues[field] = `Enter a valid ${label} of up to ${limit} characters.`;
  }
  const age = Number(values.age);
  if (!Number.isInteger(age) || age < competition.minimumAge || age > competition.maximumAge) {
    issues.age = `Enter a whole-number age from ${competition.minimumAge} to ${competition.maximumAge}.`;
  }
  if (!accepted) issues.accepted = "Accept the competition rules and consent to saving these details.";
  if (!eligible) issues.eligible = "Confirm you meet the women-only eligibility requirement.";
  return issues;
}

function normalizePhone(value: string | undefined) {
  const digits = value?.trim().replace(/[\s()-]/g, "") ?? "";
  return /^\d{10}$/.test(digits) ? `+91${digits}` : digits;
}

function formatFileSizeMb(bytes: number) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function privatePhotoIssue(file: File, maximumPhotoBytes: number) {
  if (file.type !== "image/jpeg" && file.type !== "image/png") {
    return "Unsupported file format. Please choose a JPEG or PNG photograph.";
  }
  if (file.size === 0) {
    return "Selected file is empty. Please choose a valid JPEG or PNG photograph.";
  }
  if (file.size > maximumPhotoBytes) {
    const maximumMegabytes = maximumPhotoBytes / (1024 * 1024);
    return `Selected file is ${formatFileSizeMb(file.size)}, which exceeds the ${maximumMegabytes} MB per-photo limit.`;
  }
}

function localRegistrationUrl() {
  if (process.env.NODE_ENV !== "development" || process.env.NEXT_PUBLIC_ENABLE_LOCAL_REGISTRATION !== "true") return;
  try {
    const origin = process.env.NEXT_PUBLIC_REGISTRATION_API_ORIGIN ?? "";
    const url = new URL(origin);
    if (url.origin === origin && url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
      return new URL("/api/registrations", url).href;
    }
  } catch {
    return;
  }
}

const registrationUrl = localRegistrationUrl();
const privateTestBuild =
  process.env.NEXT_PUBLIC_ENABLE_PRIVATE_TEST_FORM === "true" &&
  process.env.NEXT_PUBLIC_ENABLE_LOCAL_REGISTRATION !== "true";

function RequiredMark() {
  return <span className="required-mark" aria-hidden="true"> *</span>;
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? <p className="form-status field-error" id={`${id}-error`} role="alert"><RegistrationText text={message} field={Object.keys(tamilFields).find((field) => id.endsWith("-" + field)) as keyof typeof tamilFields | undefined} /></p> : null;
}

function RegistrationField({ field, prefix, indianMobiles = false, returning = false, error }: {
  field: FieldName; prefix: string; indianMobiles?: boolean; returning?: boolean; error?: string;
}) {
  const { draft, setDraft } = useRegistrationDraft();
  const { label, required, type } = registrationFields[field];
  const id = `${prefix}-${field}`;
  const value = draft.values[field] ?? (indianMobiles && field === "whatsapp" ? "+91 " : "");
  const feedback = { "aria-invalid": error ? true : undefined, "aria-describedby": error ? `${id}-error` : undefined };

  function updateValue(event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) {
    const input = event.currentTarget.value;
    const nextValue = indianMobiles && field === "whatsapp" ? input.replace(/^\+91\s*(?=\+91)/, "") : input;
    setDraft((current) => ({ ...current, values: { ...current.values, [field]: nextValue } }));
  }

  return (
    <div className={field === "address" || returning ? "field full" : "field"}>
      <label htmlFor={id}><Bilingual tamil={(returning ? "பதிவுசெய்த வாட்ஸ்அப் எண்" : tamilFields[field]) + (required ? "" : " (விருப்பம்)")}>{returning ? "Registered WhatsApp Number" : label}{required ? <RequiredMark /> : <span className="optional-mark"> (optional)</span>}</Bilingual></label>
      {field === "address" ? (
        <textarea name={field} id={id} required={required} rows={2} defaultValue={value} onChange={updateValue} {...feedback} />
      ) : (
        <input
          name={field} id={id} required={required} type={type} {...feedback}
          {...(field === "whatsapp" ? { value } : { defaultValue: value })} onChange={updateValue}
          min={field === "age" ? competition.minimumAge : undefined}
          max={field === "age" ? competition.maximumAge : undefined}
          step={field === "age" ? 1 : undefined}
          inputMode={field === "age" ? "numeric" : field === "whatsapp" ? "tel" : undefined}
          pattern={field === "whatsapp" ? "\\+?[0-9\\(][0-9\\s\\-\\(\\)]*" : undefined}
          title={field === "whatsapp" ? indianMobiles
            ? "Enter a valid 10-digit Indian mobile number, with or without +91."
            : "Enter a phone number using digits, spaces, hyphens, parentheses, or a leading +." : undefined}
        />
      )}
      <FieldError id={id} message={error} />
    </div>
  );
}

function PhotoInput({
  index, prefix, required, strictPhotos, limitsId, maximumPhotoBytes, onPhotoChanged, error,
}: {
  index: 0 | 1; prefix: string; required: boolean; strictPhotos: boolean; limitsId?: string; maximumPhotoBytes: number; onPhotoChanged?: (index: 0 | 1) => void; error?: string;
}) {
  const { draft, setDraft } = useRegistrationDraft();
  const guide = photoGuidelines[index];
  const id = `${prefix}-photo-${index + 1}`;
  const selection = draft.photos[index];
  const photoError = selection?.error ?? error;
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const field = input.current;
    if (!field) return;
    const transfer = new DataTransfer();
    if (selection?.file) transfer.items.add(selection.file);
    field.files = transfer.files;
  }, [selection]);

  function updateSelection(next?: PhotoSelection, failedUrl?: string) {
    if (!failedUrl) onPhotoChanged?.(index);
    setDraft((current) => {
      if (failedUrl && current.photos[index]?.url !== failedUrl) return current;
      const photos: typeof current.photos = [...current.photos];
      photos[index] = next;
      return { ...current, photos };
    });
  }

  function validateSelectedFile(file: File): PhotoSelection {
    if (strictPhotos) {
      const error = privatePhotoIssue(file, maximumPhotoBytes);
      return error ? { error } : { file, url: URL.createObjectURL(file) };
    }
    return file.type.startsWith("image/")
      ? { file, url: URL.createObjectURL(file) }
      : { error: "Choose an image file." };
  }

  return (
    <div className="upload">
      <label htmlFor={id}><Bilingual tamil={index === 0 ? "கோலப் படம்" : "கோலத்துடன் உங்கள் படம்"}>{guide.title}{required && <RequiredMark />}</Bilingual></label>
      <div className="upload-area">
        <p className="upload-hint" id={`${id}-hint`}><RegistrationText text={index === 0 ? "Show your full Kolam clearly." : "Show yourself with the same Kolam."} /></p>
        <div className="file-picker">
          <span aria-hidden="true">{selection?.file ? "Change Photo" : "Choose Photo"}</span>
          <input
            ref={input} id={id} type="file" accept={strictPhotos ? "image/jpeg,image/png" : "image/*"} required={required}
            aria-describedby={[`${id}-hint`, limitsId, photoError ? `${id}-error` : undefined].filter(Boolean).join(" ")} aria-invalid={photoError ? true : undefined}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              if (!file) return;
              updateSelection(validateSelectedFile(file));
            }}
          />
        </div>
        {selection?.file ? (
          <div className="upload-file-meta">
            <span className="file-name">{selection.file.name}</span>
            <span className="upload-file-size">{formatFileSizeMb(selection.file.size)}</span>
          </div>
        ) : (
          <p className="file-name" aria-hidden="true">No photo selected</p>
        )}
      </div>
      <div className="upload-feedback">
        <FieldError id={id} message={photoError} />
        {selection?.url && (
          <div className="upload-preview">
            <Image unoptimized src={selection.url} alt={`Preview of ${guide.title}`} width={84} height={60}
              onError={() => updateSelection({ error: "This image cannot be displayed. Please choose another file." }, selection.url)}
            />
            <button type="button" className="text-button upload-remove" onClick={() => {
              updateSelection();
              input.current?.focus();
            }}>Remove Photo</button>
          </div>
        )}
      </div>
    </div>
  );
}

async function readJsonSafely(response: Response) {
  try {
    const parsed: unknown = await response.json();
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : undefined;
  } catch {
    return undefined;
  }
}

async function uploadTarget(): Promise<{ url: string; headers: Record<string, string>; credentials: RequestCredentials }> {
  const path = "/api/private-test/submissions";
  if (process.env.NEXT_PUBLIC_RIO_HOSTED_DEMO !== "true") return { url: path, headers: {}, credentials: "same-origin" as const };
  const status = await fetch("/api/private-test/status", { cache: "no-store", signal: AbortSignal.timeout(10_000) });
  const payload = await readJsonSafely(status);
  if (!status.ok || typeof payload?.uploadOrigin !== "string" || typeof payload.uploadTicket !== "string") {
    throw new Error("Demo upload authorization unavailable");
  }
  const origin = new URL(payload.uploadOrigin);
  if (origin.protocol !== "https:" || origin.origin !== payload.uploadOrigin) throw new Error("Invalid demo upload origin");
  return { url: origin.origin + path, headers: { "X-RIO-Demo-Ticket": payload.uploadTicket }, credentials: "omit" as const };
}

const registrationUnconfirmed = "We could not confirm your registration. Try again. If your number is already registered and you did not receive a code, request code recovery below.";
const uploadUnconfirmed = "We could not confirm that your entry was submitted. Both photos are still selected. Retry the upload to confirm.";
const checkRetry = "Could not verify this photo. Retry or choose a clearer Person with Kolam photo.";
const photoBusy = "Photo uploads are busy. Your photos are still selected. Wait a moment and retry.";
const hostedPhotoGateway = process.env.NEXT_PUBLIC_RIO_HOSTED_DEMO === "true";

async function checkSelectedPhotos(main: File | undefined, person: File, signal: AbortSignal) {
  if (main) {
    const [first, second] = await Promise.all([main, person].map(async file =>
      new Uint8Array(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()))));
    if (first.every((byte, index) => byte === second[index])) return "Choose two different photos.";
  }
  const { response, payload: result } = await retryPhotoRequest(async () => {
    const target = await uploadTarget();
    const response = await fetch(target.url + "?check=person", {
      method: "POST", headers: { ...target.headers, "Content-Type": person.type }, credentials: target.credentials,
      redirect: "error", body: person, signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
    });
    return { response, payload: await readJsonSafely(response) };
  }, { signal, crossOrigin: hostedPhotoGateway });
  if (response.status === 204) return "";
  if (response.status === 429) return photoBusy;
  return result?.code === "PERSON_NOT_DETECTED" ? "No person detected. Please upload a photo of yourself with your Kolam." : checkRetry;
}

function RegistrationLayout({ introduction, children, credentials, participantId }: {
  introduction: ReactNode;
  children: ReactNode;
  credentials?: { whatsapp: string; returningCode: string };
  participantId?: string;
}) {
  return <div className="closing-grid">
    <div className="closing-form">{children}</div>
    <div className="closing-story">
      {introduction}
      <ParticipantUpdates key={credentials ? participantId ?? "verified" : "manual"} credentials={credentials} />
    </div>
  </div>;
}

const registrationClosedMessage = "Registrations are currently closed. Please check the competition schedule for updates.";

export function Registration({ id, children, competitionOpen, finalOpen = false, revised = false, official = false }: { id: "registration"; children: ReactNode; competitionOpen?:boolean; finalOpen?:boolean; revised?:boolean; official?:boolean }) {
  const router = useRouter();
  const { returning, toggleMode, clearDrafts, draft, setDraft } = useRegistrationDraft();
  const [privateTestActive, setPrivateTestActive] = useState(false);
  const [workflow, setWorkflow] = useState(false);
  const [indianMobiles, setIndianMobiles] = useState(false);
  const [recoveryEnabled, setRecoveryEnabled] = useState(false);
  const [registrationUncertain, setRegistrationUncertain] = useState(false);
  const [maximumPhotoBytes, setMaximumPhotoBytes] = useState(previousPhotoLimit);
  const [registrationId, setRegistrationId] = useState("");
  const [dayRefresh, refreshDay] = useState(0);
  const [returningCode, setReturningCode] = useState("");
  const [issuedCode, setIssuedCode] = useState("");
  const [member, setMember] = useState<{ mobile: string; code: string; registrationId: string; finalEligible?: boolean; allowance?: "DAILY" | "FINAL_ONCE"; week: number; remaining: number | null; registered: boolean; publicId?: string;
    missingProfile?: MissingProfile; context?: EntryContext }>();
  const [clientWorkflow, setClientWorkflow] = useState(false);
  const [receipt, setReceipt] = useState<{ week: number; remaining: number; returning: boolean; final: boolean }>();
  const [lookupError, setLookupError] = useState<{ mobile: string; code: string; message: string; reason?: string }>();
  const [eligible, setEligible] = useState(false);
  const [adConsent, setAdConsent] = useState(false);
  const [formIssues, setFormIssues] = useState<FormIssues>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitPhase, setSubmitPhase] = useState<"idle" | "registering" | "uploading" | "retrying">("idle");
  const [publicId, setPublicId] = useState<string>();
  const [registeredParticipantId, setRegisteredParticipantId] = useState<string>();
  const [submissionId, setSubmissionId] = useState<string>();
  const [error, setError] = useState("");
  const submissionLock = useRef<"idle" | "saving" | "saved">("idle");
  const registeredParticipantRef = useRef<string | undefined>(undefined);
  const participantProof = useRef<{ mobile: string; code: string; context?: EntryContext } | undefined>(undefined);
  const uploadIdempotencyKeyRef = useRef<string | undefined>(undefined);
  const heading = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const focusInvalid = useRef(false);
  const confirmation = useRef<HTMLElement>(null);
  const confirmationHeading = useRef<HTMLHeadingElement>(null);
  const leadTracker = useRef(
    createLeadTracker({
      hasConsent: () => hasAdTrackingConsent((key) => localStorage.getItem(key)),
      getFbq: () => (window as { fbq?: (...args: unknown[]) => void }).fbq,
      storage: typeof window !== "undefined" ? window.sessionStorage : undefined,
    }),
  );
  const partialConfirmation = useRef<HTMLDListElement>(null);
  const normalized = normalizePhone(draft.values.whatsapp);
  const mobilePattern = workflow || official
    ? indianMobiles || official ? /^\+91[6-9]\d{9}$/ : /^\+120255501\d{2}$/
    : /^\+[1-9]\d{7,14}$/;
  const mobileMessage = workflow || official
    ? indianMobiles || official ? "Enter a valid 10-digit Indian mobile number, with or without +91." : "Enter an approved test WhatsApp number."
    : "Enter a 10-digit Indian number or an international number with its + country code.";
  const mobile = mobilePattern.test(normalized) ? normalized : "";
  const currentMember = member?.mobile === mobile ? member : undefined;
  const isReturning = returning;
  const code = returningCode.trim();
  const lookupCode = returning && completeReturningCode(code) ? code : "";
  const verifiedMember = currentMember?.code === lookupCode && currentMember.registrationId === registrationId ? currentMember : undefined;
  const finalEligibilityMessage = "Only published shortlisted participants may enter the final round.";
  const finalAllowanceMessage = "Each shortlisted participant can submit only one Kolam entry during the entire final round.";
  const finalSubmittedMessage = "You have already submitted your final-round entry.";
  const showEntryFields = !finalOpen || (isReturning && verifiedMember?.finalEligible === true && (verifiedMember.remaining ?? 0) > 0);
  const limitReachedMessage = verifiedMember?.allowance === "DAILY"
    ? "You already submitted an entry today. Your allowance resets at midnight IST."
    : verifiedMember?.allowance === "FINAL_ONCE" ? finalSubmittedMessage : weeklyLimitMessage;
  const activeLookupError = lookupError?.mobile === mobile && lookupError?.code === lookupCode ? lookupError : undefined;
  const submissionWindowClosed = competitionOpen === false && !(finalOpen && isReturning);
  const checkingMobile = !submissionWindowClosed && workflow && mobile && !verifiedMember && !activeLookupError && !registeredParticipantId && !publicId;
  const missing = !registeredParticipantId && isReturning ? verifiedMember?.missingProfile : undefined;
  const fields: FieldName[] = isReturning ? ["whatsapp", ...(missing?.address ? ["address" as const] : [])] : Object.keys(registrationFields) as FieldName[];
  const headingId = `${id}-heading`;
  const previewId = `${id}-preview`;
  const local = Boolean(registrationUrl && !returning);
  const privateSubmission = Boolean(privateTestActive && !local && (!returning || workflow));
  const submissionActive = local || privateSubmission;
  const showCompetitionFields = official || clientWorkflow;
  const exhausted = workflow && verifiedMember?.remaining === 0;
  const needsProfile = !registeredParticipantId && (!(official || workflow) || !isReturning);
  const [kolam, verification] = draft.photos;
  const mainFile = kolam?.error ? undefined : kolam?.file;
  const personFile = verification?.error ? undefined : verification?.file;
  const [photoAttempt, retryPhoto] = useState(0);
  const [photoCheck, setPhotoCheck] = useState<{ main?: File; person: File; attempt: number; error: string }>();
  const currentPhotoCheck = photoCheck && photoCheck.main === mainFile && photoCheck.person === personFile && photoCheck.attempt === photoAttempt
    ? photoCheck : undefined;
  const checkingPhoto = Boolean(showEntryFields && !submissionWindowClosed && privateSubmission && personFile && !currentPhotoCheck);
  useEffect(() => {
    if (!showEntryFields || submissionWindowClosed || !privateSubmission || !personFile) return;
    const controller = new AbortController();
    void checkSelectedPhotos(mainFile, personFile, controller.signal).catch(() => checkRetry).then(error => {
      if (!controller.signal.aborted) setPhotoCheck({ main: mainFile, person: personFile, attempt: photoAttempt, error });
    });
    return () => controller.abort();
  }, [showEntryFields, submissionWindowClosed, privateSubmission, mainFile, personFile, photoAttempt]);


  useEffect(() => {
    if (!privateTestBuild || registrationUrl) return;
    if (window.location.protocol !== "https:" &&
        (window.location.protocol !== "http:" || !["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname))) {
      return;
    }
    const controller = new AbortController();
    fetch("/api/private-test/status", { cache: "no-store", signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: unknown) => {
        if (payload && typeof payload === "object" && (payload as { enabled?: unknown }).enabled === true) {
          setPrivateTestActive(true);
          const advertisedLimit = (payload as { maxPhotoBytes?: unknown }).maxPhotoBytes;
          if (advertisedLimit === previousPhotoLimit || advertisedLimit === revisedPhotoLimit) {
            setMaximumPhotoBytes(advertisedLimit);
          }
          setWorkflow((payload as { participantWorkflow?: unknown }).participantWorkflow === true);
          setIndianMobiles((payload as { indianMobiles?: unknown }).indianMobiles === true);
          setRecoveryEnabled((payload as { recoveryEnabled?: unknown }).recoveryEnabled === true);
          setClientWorkflow((payload as { clientWorkflow?: unknown }).clientWorkflow === true);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const completed = (local && Boolean(publicId)) || (privateSubmission && Boolean(publicId && submissionId));
    if (!completed) return;
    confirmationHeading.current?.focus({ preventScroll: true });
    confirmation.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [local, privateSubmission, publicId, submissionId]);

  useEffect(() => {
    if (!submitting && error) partialConfirmation.current?.focus();
  }, [submitting, error]);

  function clearIssue(field: keyof FormIssues) {
    setFormIssues((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  function handlePhotoChanged(index: 0 | 1) {
    if (index === 0) clearIssue("photo-1");
    clearIssue("photo-2");
    if (privateSubmission) {
      uploadIdempotencyKeyRef.current = crypto.randomUUID();
    }
  }

  function showIssues(issues: FormIssues, photoCheckFailed = false) {
    focusInvalid.current = Object.keys(issues).length > 0 || photoCheckFailed;
    setFormIssues(issues);
  }

  useEffect(() => {
    if (!focusInvalid.current) return;
    focusInvalid.current = false;
    const first = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (!first) return;
    const field = first.closest(".upload, .terms, .field") ?? first;
    field.scrollIntoView({ block: "center" });
    first.focus({ preventScroll: true });
  }, [formIssues]);

  function showBackendIssues(value: object) {
    const fields = value as Record<string, unknown>;
    const issues: FormIssues = {};
    for (const field of [...Object.keys(registrationFields) as FieldName[], "accepted", "eligible", "instagramConfirmed"] as const) {
      if (typeof fields[field] === "string") issues[field] = fields[field];
    }
    if (Object.keys(issues).length) showIssues(issues);
    else setError("Check your registration details.");
  }

  useEffect(() => {
    if (!revised) return;
    const day = 24 * 60 * 60_000;
    const delay = day - (Date.now() + 330 * 60_000) % day;
    const timeout = setTimeout(() => refreshDay((value) => value + 1), delay);
    return () => clearTimeout(timeout);
  }, [dayRefresh, revised]);

  useEffect(() => {
    if (submissionWindowClosed || !workflow || !mobile || registeredParticipantId || publicId) return;
    const controller = new AbortController();
    const report = (message: string, reason?: string) => {
      if (!controller.signal.aborted) setLookupError({ mobile, code: lookupCode, message, reason });
    };
    const timer = setTimeout(async () => {
      try {
        const response = await fetch("/api/private-test/member-status", {
          method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
          body: JSON.stringify({ whatsapp: mobile, ...(lookupCode ? { returningCode: lookupCode, ...(registrationId.trim() ? { registrationId: registrationId.trim() } : {}) } : {}) }),
        });
        const result = await readJsonSafely(response);
        if (controller.signal.aborted) return;
        if (response.status === 401 && result?.code === "PARTICIPANT_AUTH_REQUIRED") {
          report("The WhatsApp number and private returning code do not match. Check them or request code recovery.", result.code);
          return;
        }
        if (!response.ok || !result || typeof result.week !== "number" || typeof result.registered !== "boolean" ||
            !(result.remaining === null || typeof result.remaining === "number")) {
          report(typeof result?.message === "string" ? result.message : "We could not check your mobile number and current week.",
            typeof result?.code === "string" ? result.code : undefined);
          return;
        }
        const publicId = typeof result.publicId === "string" && participantIdPattern.test(result.publicId) ? result.publicId : undefined;
        setLookupError(undefined);
        const requirements = result.missingProfile as Partial<MissingProfile> | undefined;
        const missingProfile = requirements ? { address: requirements.address === true, instagram: requirements.instagram === true,
          consent: requirements.consent === true } : undefined;
        const context = typeof result.competitionId === "string" && entryIdPattern.test(result.competitionId) &&
          typeof result.roundId === "string" && entryIdPattern.test(result.roundId) ? { competitionId:result.competitionId,roundId:result.roundId } : undefined;
        setMember({ mobile, code:lookupCode, registrationId, finalEligible: typeof result.finalEligible === "boolean" ? result.finalEligible : undefined,
          allowance: result.allowance === "DAILY" || result.allowance === "FINAL_ONCE" ? result.allowance : undefined, week:result.week,remaining:result.remaining,registered:result.registered,publicId,missingProfile,context });
      } catch {
        report("The private registration service is unavailable. Try again shortly.");
      }
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [submissionWindowClosed, workflow, mobile, lookupCode, registrationId, registeredParticipantId, publicId, dayRefresh]);

  function changeMode() {
    toggleMode();
    setMember(undefined);
    setLookupError(undefined);
    setReturningCode("");
    setRegistrationId("");
    setFormIssues({});
    setError("");
    setRegistrationUncertain(false);
    heading.current?.focus();
  }

  async function submitLocalRegistration({ values, accepted, eligible }: RegistrationProfile) {
    if (!registrationUrl) return;

    submissionLock.current = "saving";
    setSubmitting(true);
    setSubmitPhase("registering");
    try {
      const response = await fetch(registrationUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...values, age: Number(values.age), accepted, eligible }),
        signal: AbortSignal.timeout(8000),
      });
      const result = await readJsonSafely(response);
      if (response.status === 201 && typeof result?.publicId === "string" && participantIdPattern.test(result.publicId)) {
        submissionLock.current = "saved";
        setPublicId(result.publicId);
        setDraft({ values: {}, photos: [], accepted: false });
        setEligible(false);
      } else if (response.status === 422 && result?.fields && typeof result.fields === "object") {
        showBackendIssues(result.fields);
      } else if (response.status === 409) {
        setError("This WhatsApp number is already registered. Returning-participant verification is not available yet.");
      } else if (response.status === 429) {
        setError("Too many attempts. Please wait a minute and try again.");
      } else {
        setError("Registration is temporarily unavailable. Please try again.");
      }
    } catch {
      setError("Could not confirm registration. Check that the local backend is running and try again.");
    } finally {
      if (submissionLock.current === "saving") submissionLock.current = "idle";
      setSubmitting(false);
      setSubmitPhase("idle");
    }
  }

  async function submitPrivateIntegration(profile: RegistrationProfile, mainPhoto: File, verificationPhoto: File) {
    const { values, accepted, eligible } = profile;
    submissionLock.current = "saving";
    setSubmitting(true);
    try {
      if (!registeredParticipantRef.current) {
        if (workflow && isReturning && verifiedMember?.publicId) {
          if (clientWorkflow && (missing?.address || missing?.instagram || missing?.consent)) {
            const updated = await fetch("/api/private-test/member-status", { method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ whatsapp: verifiedMember.mobile, returningCode: returningCode.trim(), ...verifiedMember.context,profile: {
                address: values.address, instagramConfirmed: profile.instagramConfirmed, photoUsageConsent: profile.photoUsageConsent,
              } }), signal: AbortSignal.timeout(10_000) }).catch(() => undefined);
            if (!updated?.ok) { setError("Could not save your additional registration details. Check them and try again."); return; }
          }
          registeredParticipantRef.current = verifiedMember.publicId;
          setRegisteredParticipantId(verifiedMember.publicId);
          participantProof.current = { mobile:verifiedMember.mobile,code:returningCode.trim(),context:verifiedMember.context };
        } else {
          setSubmitPhase("registering");
          setRegistrationUncertain(false);
          let regResponse: Response;
          try {
            regResponse = await fetch("/api/private-test/registrations", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ ...values, ...verifiedMember?.context,age:Number(values.age),accepted,eligible,...(clientWorkflow ? {
                instagramConfirmed: profile.instagramConfirmed, photoUsageConsent: profile.photoUsageConsent,
              } : {}) }),
              signal: AbortSignal.timeout(12_000),
            });
          } catch {
            setRegistrationUncertain(workflow);
            setError(registrationUnconfirmed);
            return;
          }
          const regResult = await readJsonSafely(regResponse);
          const newCode = typeof regResult?.returningCode === "string" ? regResult.returningCode : "";
          const registered = regResponse.status === 201 && typeof regResult?.publicId === "string" &&
            participantIdPattern.test(regResult.publicId) &&
            (!workflow || (completeReturningCode(newCode) && newCode.startsWith(regResult.publicId + ".")));
          if (registered && typeof regResult?.publicId === "string") {
            registeredParticipantRef.current = regResult.publicId;
            setRegisteredParticipantId(regResult.publicId);
            if (newCode) {
              participantProof.current = { mobile:values.whatsapp ?? "",code:newCode,context:verifiedMember?.context };
              setIssuedCode(newCode);
            }
            uploadIdempotencyKeyRef.current ??= crypto.randomUUID();
          } else if (regResponse.status === 422 && regResult?.fields && typeof regResult.fields === "object") {
            showBackendIssues(regResult.fields);
            return;
          } else if (regResult?.code === "ROUND_CLOSED") {
            setError(registrationClosedMessage);
            return;
          } else if (regResponse.status === 409 && (!workflow || regResult?.code === "ALREADY_REGISTERED")) {
            if (workflow) {
              setRegistrationUncertain(true);
              setMember((current) => current && current.mobile === mobile ? { ...current, registered: true, remaining: null } : current);
            }
            setError(workflow ? "This WhatsApp number is registered. Use your private returning code." : "This WhatsApp number is already registered.");
            return;
          } else if (regResponse.ok || regResponse.status >= 500) {
            setRegistrationUncertain(workflow);
            setError(registrationUnconfirmed);
            return;
          } else if (typeof regResult?.message === "string") {
            setError(regResult.message);
            return;
          } else {
            setError("Registration is temporarily unavailable. Please try again.");
            return;
          }
        }
      }

      if (!registeredParticipantRef.current || (workflow && !participantProof.current)) {
        setError("The private participant proof could not be confirmed.");
        return;
      }

      setSubmitPhase("uploading");
      const idempotencyKey = uploadIdempotencyKeyRef.current ?? crypto.randomUUID();
      uploadIdempotencyKeyRef.current = idempotencyKey;
      const body = new FormData();
      body.append("publicId", registeredParticipantRef.current);
      body.append("kolam", mainPhoto);
      body.append("verification", verificationPhoto);

      let uploadResponse: Response;
      let uploadResult: Awaited<ReturnType<typeof readJsonSafely>>;
      const proof = participantProof.current;
      try {
        async function send() {
          const target = await uploadTarget();
          const response = await fetch(target.url, {
            method: "POST",
            credentials: target.credentials,
            redirect: "error",
            headers: {
              ...target.headers,
              "Idempotency-Key": idempotencyKey,
              ...(proof ? {
                "X-RIO-Participant-Code": proof.code,
                "X-RIO-Participant-Mobile": proof.mobile,
                ...(proof.context ? { "X-RIO-Competition":proof.context.competitionId,
                  "X-RIO-Round":proof.context.roundId } : {}),
              } : {}),
            },
            body,
            signal: AbortSignal.timeout(60_000),
          });
          return { response, payload: await readJsonSafely(response) };
        }
        ({ response: uploadResponse, payload: uploadResult } = await retryPhotoRequest(send, {
          crossOrigin: hostedPhotoGateway, onWait: waiting => setSubmitPhase(waiting ? "retrying" : "uploading"),
        }));
      } catch {
        setError(uploadUnconfirmed);
        return;
      }

      const entryReference = uploadResult?.submissionId;
      const confirmedEntry = typeof entryReference === "string" &&
        /^RIO\d{3,19}-W[1-9]\d{0,3}-(?:0[1-9]|[1-9]\d{1,9})$/.test(entryReference);
      const submitted = (uploadResponse.status === 201 || uploadResponse.status === 200) &&
        typeof uploadResult?.publicId === "string" && uploadResult.publicId.startsWith("RIO-") &&
        (!(workflow && official) || (confirmedEntry && entryReference.startsWith(registeredParticipantRef.current + "-W")));
      if (submitted && uploadResult && typeof uploadResult.publicId === "string") {
        submissionLock.current = "saved";
        const confirmedId = typeof uploadResult.submissionId === "string" ? uploadResult.submissionId : uploadResult.publicId;
        leadTracker.current.trackLead(confirmedId);
        const returningCodeValue = workflow && proof ? proof.code : undefined;
        const weekValue = typeof uploadResult.week === "number" ? uploadResult.week : undefined;
        const remainingValue = typeof uploadResult.remaining === "number" ? uploadResult.remaining : undefined;
        const isFinalEntry = Boolean(finalOpen && verifiedMember?.allowance === "FINAL_ONCE");
        writeThankYouConfirmation(
          {
            publicId: registeredParticipantRef.current,
            submissionId: confirmedId,
            ...(returningCodeValue ? { returningCode: returningCodeValue } : {}),
            ...(weekValue !== undefined ? { week: weekValue } : {}),
            ...(remainingValue !== undefined ? { remaining: remainingValue } : {}),
            returning: isReturning,
            final: isFinalEntry,
          },
          typeof window !== "undefined" ? window.sessionStorage : undefined,
        );
        setSubmissionId(confirmedId);
        setPublicId(registeredParticipantRef.current);
        if (weekValue !== undefined && remainingValue !== undefined) {
          setReceipt({ week: weekValue, remaining: remainingValue, returning: isReturning, final: isFinalEntry });
        }
        if (returningCodeValue) setIssuedCode(returningCodeValue);
        clearDrafts();
        setReturningCode("");
        setMember(undefined);
        setLookupError(undefined);
        participantProof.current = undefined;
        setEligible(false);
        router.push("/thank-you");
        return;
      }

      if (uploadResult?.code === "UPLOAD_KEY_CONFLICT") {
        uploadIdempotencyKeyRef.current = crypto.randomUUID();
      }
      if (workflow && ["WEEKLY_LIMIT_REACHED", "DAILY_LIMIT_REACHED", "FINAL_LIMIT_REACHED"].includes(String(uploadResult?.code))) {
        setMember((current) => current && { ...current, remaining: 0 });
        setRegisteredParticipantId(undefined);
        registeredParticipantRef.current = undefined;
      }
      setError(
        uploadResponse.status === 429 ? photoBusy : uploadResult?.code === "ROUND_CLOSED"
          ? registrationClosedMessage
          : uploadResult?.code === "FINAL_LIMIT_REACHED" ? finalSubmittedMessage
          : uploadResult?.code === "WEEKLY_LIMIT_REACHED" ? weeklyLimitMessage
          : typeof uploadResult?.message === "string"
            ? uploadResult.message
            : uploadUnconfirmed,
      );
    } finally {
      if (submissionLock.current === "saving") submissionLock.current = "idle";
      setSubmitting(false);
      setSubmitPhase("idle");
    }
  }

  useEffect(() => {
    const syncConsent = () => {
      setAdConsent(readAdConsent((key) => localStorage.getItem(key)) === "allowed");
    };
    const timer = window.setTimeout(syncConsent, 0);
    window.addEventListener("storage", syncConsent);
    window.addEventListener(adConsentUpdatedEvent, syncConsent);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("storage", syncConsent);
      window.removeEventListener(adConsentUpdatedEvent, syncConsent);
    };
  }, []);

  function collectIssues(form: HTMLFormElement, profile: RegistrationProfile, editing = false) {
    const issues = needsProfile ? profileIssues(profile) : {};
    if (showCompetitionFields && (needsProfile || missing?.instagram) && !profile.instagramConfirmed) {
      issues.instagramConfirmed = "Confirm that you follow RIO Hospital on Instagram.";
    }
    if (missing?.address && (!profile.values.address?.trim() || profile.values.address.length > 500 || profile.values.address.includes("\0"))) {
      issues.address = "Enter your full address (up to 500 characters).";
    }
    if (!registeredParticipantId) {
      const actualMobile = normalizePhone(profile.values.whatsapp);
      if (!mobilePattern.test(actualMobile) || (profile.values.whatsapp?.length ?? 0) > 40) issues.whatsapp = mobileMessage;
      else if (!editing && workflow && actualMobile !== mobile) {
        issues.whatsapp = "Enter your WhatsApp number again so availability can be checked.";
      }
      if ((official || workflow) && isReturning) {
        const returningInput = form.elements.namedItem("returning-code");
        const enteredCode = returningInput instanceof HTMLInputElement ? returningInput.value.trim() : "";
        if (!completeReturningCode(enteredCode)) issues["returning-code"] = "Enter your complete private returning code.";
        else if (!editing && activeLookupError?.reason === "PARTICIPANT_AUTH_REQUIRED") {
          issues["returning-code"] = activeLookupError.message;
        } else if (!editing && (enteredCode !== lookupCode || (!verifiedMember?.publicId && !activeLookupError))) {
          issues["returning-code"] = "Wait for your private returning code to be verified, then submit again.";
        }
      }
    }
    if (!local && (official || privateSubmission) && !editing) {
      const mainIssue = kolam?.file ? privatePhotoIssue(kolam.file, maximumPhotoBytes) : kolam?.error ?? "Choose a Kolam Photo.";
      const verificationIssue = verification?.file ? privatePhotoIssue(verification.file, maximumPhotoBytes)
        : verification?.error ?? "Choose a Person with Kolam photo.";
      if (mainIssue) issues["photo-1"] = mainIssue;
      if (verificationIssue) issues["photo-2"] = verificationIssue;
    }
    return issues;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submissionLock.current !== "idle") return;
    setError("");
    if (submissionWindowClosed) {
      setFormIssues({});
      setError(finalOpen ? finalEligibilityMessage : registrationClosedMessage);
      return;
    }
    if (!submissionActive && !official) {
      setError("Registration is unavailable on this page.");
      return;
    }
    if (activeLookupError?.reason === "ROUND_CLOSED" || exhausted) {
      setFormIssues({});
      setError(exhausted ? verifiedMember?.finalEligible === false ? finalEligibilityMessage : limitReachedMessage : registrationClosedMessage);
      return;
    }
    if (!showEntryFields) {
      setError(activeLookupError?.message ?? "Paste the full private returning code from your receipt to check entry availability.");
      return;
    }
    const form = event.currentTarget;
    const profile = readRegistrationProfile(form);
    const issues = collectIssues(form, profile);
    showIssues(issues, Boolean(currentPhotoCheck?.error));
    if (Object.keys(issues).length || currentPhotoCheck?.error) return;
    if (!submissionActive) {
      setError("Registration is temporarily unavailable. Please try again.");
      return;
    }
    if (workflow && !registeredParticipantId &&
        (activeLookupError || !verifiedMember || verifiedMember.remaining === null || (isReturning && !verifiedMember.publicId))) {
      setError(activeLookupError?.message ?? "Wait for the competition week to be checked, then submit again.");
      return;
    }
    if (privateSubmission && !currentPhotoCheck) {
      setError("Wait for the photo check to finish.");
      return;
    }
    if (local) await submitLocalRegistration(profile);
    else if (kolam?.file && verification?.file) await submitPrivateIntegration(profile, kolam.file, verification.file);
  }

  if (local && publicId) {
    return (
      <RegistrationLayout introduction={children}><section ref={confirmation} className="registration registration-confirmation" id={id} aria-labelledby={headingId}>
        <h2 ref={confirmationHeading} id={headingId} tabIndex={-1}><RegistrationText text="Thank you for registering!" /></h2>
        <p><RegistrationText text="Your registration was successful. No competition entry was submitted." /></p>
        <dl className="registration-reference">
          <dt><RegistrationText text="Registration ID" /></dt>
          <dd>{publicId}</dd>
        </dl>
        <p><RegistrationText text="Please keep your registration ID for future reference." /></p>
      </section></RegistrationLayout>
    );
  }

  if (privateSubmission && publicId && submissionId) {
    return (
      <RegistrationLayout introduction={children}><section ref={confirmation} className="registration registration-confirmation" id={id} aria-labelledby={headingId}>
        <h2 ref={confirmationHeading} id={headingId} tabIndex={-1}><RegistrationText text={(receipt?.returning ?? returning) ? "Entry submitted successfully!" : "Thank you for registering!"} /></h2>
        <p><RegistrationText text="Your entry has been submitted successfully." /></p>
        {receipt?.final && receipt.remaining === 0 && <p role="status"><RegistrationText text={finalSubmittedMessage} /></p>}
        <dl className="registration-reference">
          <dt><RegistrationText text="Submission ID" /></dt>
          <dd>{submissionId}</dd>
          {workflow && issuedCode && <>
            <dt><RegistrationText text="Private Returning Code" /></dt>
            <dd><code style={{ overflowWrap: "anywhere" }}>{issuedCode}</code></dd>
          </>}
        </dl>
        <p><RegistrationText text={workflow && issuedCode ? "Save your submission ID and keep your returning code private."
          : "Save your submission ID."} /></p>
        {workflow && (receipt?.remaining ?? 0) > 0 && <button type="button" className="button secondary" onClick={() => {
          if (!returning) toggleMode();
          setReturningCode("");
          setLookupError(undefined);
          participantProof.current = undefined;
          setMember(undefined);
          setFormIssues({});
          setPublicId(undefined);
          setSubmissionId(undefined);
          setRegisteredParticipantId(undefined);
          setReceipt(undefined);
          setIssuedCode("");
          registeredParticipantRef.current = undefined;
          uploadIdempotencyKeyRef.current = undefined;
          submissionLock.current = "idle";
        }}>Submit another entry</button>}
      </section></RegistrationLayout>
    );
  }

  const savedReturningCode = workflow && issuedCode && registeredParticipantId ? (
    <div className="registration-reference">
      <p><RegistrationText text="Registration ID" /> <strong>{registeredParticipantId}</strong></p>
      <p><RegistrationText text="Save this private returning code before closing or refreshing this page." /></p>
      <code style={{ overflowWrap: "anywhere" }}>{issuedCode}</code>
    </div>
  ) : null;

  if (submitting) return (
    <RegistrationLayout introduction={children}><section className="registration registration-confirmation" id={id} aria-busy="true" aria-labelledby={headingId}>
      <h2 id={headingId}>Submitting…</h2>
      <div className="upload-progress-bar" aria-hidden="true" />
      <p role="status" className="form-status">{submitPhase === "registering" || local ? "Saving your registration details…"
        : submitPhase === "retrying" ? "Photo uploads are busy. Retrying your photos automatically…" : "Uploading both photos securely. Large photos may take up to a minute…"}</p>
      {savedReturningCode}
    </section></RegistrationLayout>
  );

  const uploadLimitsId = !local && (official || privateSubmission) ? `${id}-photo-limits` : undefined;
  const previewNote = local ? "Local test · Use synthetic details. Optional photo previews stay in this browser."
    : !official && !privateSubmission ? "Preview only · Details and photos stay in this browser. Submission is disabled." : undefined;
  const awaitingPhotoRetry = Boolean(privateSubmission && registeredParticipantId && !submissionId);
  const submitLabel = local
    ? submitting ? "Registering…" : "Register participant"
    : privateSubmission
      ? submitPhase === "registering"
        ? "Registering…"
        : submitPhase === "uploading"
          ? "Uploading photos…"
          : awaitingPhotoRetry
            ? "Retry Photo Upload"
            : "Submit Entry"
      : "Submit Entry";

  return (
    <RegistrationLayout introduction={children} participantId={verifiedMember?.publicId}
      credentials={isReturning && lookupCode && verifiedMember?.registered ? { whatsapp: mobile, returningCode: lookupCode } : undefined}>
    <section className="registration registration-entry" id={id} aria-labelledby={headingId}>
      <h2 ref={heading} id={headingId} tabIndex={-1}><RegistrationText text={isReturning ? "Submit Another Kolam" : "Register for the Competition"} /></h2>
      {finalOpen && <p className="form-status"><RegistrationText text={finalEligibilityMessage} /></p>}
      {previewNote && <p className="preview-note" id={previewId}>{previewNote}</p>}
      <form ref={formRef} key={returning ? "repeat" : "new"} aria-labelledby={headingId} autoComplete="off" method="post" noValidate
        onChange={(event) => {
          const field = (event.target as HTMLElement).id.slice(id.length + 1) as keyof FormIssues;
          if (!formIssues[field] || field === "photo-1" || field === "photo-2") return;
          const form = event.currentTarget;
          const issue = collectIssues(form, readRegistrationProfile(form), true)[field];
          if (issue) setFormIssues((current) => ({ ...current, [field]: issue }));
          else clearIssue(field);
        }} onSubmit={submit}>
        {(!finalOpen || isReturning) && !awaitingPhotoRetry && <div className="form-grid">
          {fields.map((field) => <RegistrationField key={field} field={field} prefix={id}
            indianMobiles={official || indianMobiles} returning={isReturning} error={formIssues[field]} />)}
          {revised && isReturning && <div className="field full">
            <label htmlFor={`${id}-returning-registration-id`}><Bilingual tamil="பதிவு எண்"><strong>Registration ID</strong> (optional)</Bilingual></label>
            <input id={`${id}-returning-registration-id`} type="text" value={registrationId} autoComplete="off" maxLength={22}
              placeholder="RIO001"
              onChange={(event) => { setRegistrationId(event.target.value); setLookupError(undefined); setError(""); }} />
          </div>}
          {(official || workflow) && isReturning && <div className="field full">
            <label htmlFor={`${id}-returning-code`}><Bilingual tamil="தனிப்பட்ட மறுபதிவுக் குறியீடு">Private returning code <RequiredMark /></Bilingual></label>
            <input id={`${id}-returning-code`} name="returning-code" type="password" value={returningCode} required
              aria-invalid={formIssues["returning-code"] ? true : undefined}
              aria-describedby={formIssues["returning-code"] ? `${id}-returning-code-error` : undefined}
              maxLength={84} autoComplete="new-password" onChange={(event) => { setReturningCode(event.target.value); setError(""); }} />
            <FieldError id={`${id}-returning-code`} message={formIssues["returning-code"]} />
          </div>}
        </div>}
        {checkingMobile && <p className="form-status" role="status">Checking entry availability…</p>}
        {!submissionWindowClosed && workflow && isReturning && !lookupCode && !awaitingPhotoRetry && (
          <p className="form-status" role="status"><RegistrationText text="Paste the full private returning code from your receipt to check entry availability." /></p>
        )}
        {!submissionWindowClosed && workflow && verifiedMember?.remaining != null && <p className="form-status" role="status">
          <RegistrationText text={verifiedMember.finalEligible === false ? "You have not qualified for the exclusive final round." : verifiedMember.remaining === 0
            ? limitReachedMessage : finalOpen ? "You qualified for the exclusive final round." : "Entries are open."} />
        </p>}
        {activeLookupError && !awaitingPhotoRetry && <div role="status">
          <p className="form-status"><RegistrationText text={activeLookupError.message} /></p>
          {activeLookupError.reason !== "ROUND_CLOSED" && <button type="button" className="text-button" onClick={() => {
            setLookupError(undefined);
            refreshDay((attempt) => attempt + 1);
          }}><RegistrationText text="Retry checking entry availability" /></button>}
        </div>}
        {finalOpen && verifiedMember?.allowance === "FINAL_ONCE" && <p><RegistrationText text={finalAllowanceMessage} /></p>}
        {showEntryFields && <>
        {awaitingPhotoRetry && (
          <div className="registration-reference" role="status">
            <dl ref={partialConfirmation} tabIndex={-1}>
              <dt><RegistrationText text="Registration ID" /></dt>
              <dd>{registeredParticipantId}</dd>
            </dl>
            <p className="registration-partial-note">
              <RegistrationText text="Your registration is saved. Your entry is not confirmed yet. Retry both photo uploads below." />
            </p>
            {workflow && issuedCode && <p className="registration-partial-note">
              <Bilingual tamil="மீண்டும் சமர்ப்பிப்பதற்கான தனிப்பட்ட குறியீட்டைப் பத்திரமாக வைத்துக்கொள்ளுங்கள்.">Save your private returning code:</Bilingual> <code style={{ overflowWrap: "anywhere" }}>{issuedCode}</code>
            </p>}
          </div>
        )}
        {showCompetitionFields && (needsProfile || missing?.instagram) && <section className="field full registration-instagram" aria-labelledby={`${id}-instagram-heading`}>
          <div className="registration-instagram-header">
            <div className="registration-instagram-account">
              <Image src="/images/instagram-gradient.png" unoptimized width={26} height={26} alt="" />
              <div>
                <h3 id={`${id}-instagram-heading`}>Follow RIO Hospital</h3>
                <p>@riochildrenhospitals</p>
              </div>
            </div>
            <a className="button" href={instagram} target="_blank" rel="noopener noreferrer">
              <Image src="/images/instagram-gradient.png" unoptimized width={18} height={18} alt="" />
              Follow on Instagram
            </a>
          </div>
          <div className="registration-instagram-confirmation">
            <label className="terms">
              <input type="checkbox" name="instagramConfirmed" id={`${id}-instagramConfirmed`} required
                checked={draft.instagramConfirmed ?? false} aria-invalid={Boolean(formIssues.instagramConfirmed)}
                aria-describedby={`${id}-instagram-eligibility${formIssues.instagramConfirmed ? ` ${id}-instagramConfirmed-error` : ""}`}
                onChange={(event) => setDraft((current) => ({ ...current, instagramConfirmed: event.target.checked }))} />
              <span><Bilingual tamil="ரியோ மருத்துவமனையை இன்ஸ்டாகிராமில் பின்தொடர்வதை உறுதிசெய்கிறேன்.">I confirm that I follow RIO Hospital on Instagram.<RequiredMark /></Bilingual></span>
            </label>
            <FieldError id={`${id}-instagramConfirmed`} message={formIssues.instagramConfirmed} />
            <p className="registration-instagram-note" id={`${id}-instagram-eligibility`}><Bilingual tamil="தேர்வுக்கும் பரிசுகளைப் பெறுவதற்கும் ரியோ மருத்துவமனையைப் பின்தொடர வேண்டும்.">Following RIO Hospital is required for shortlisting and prizes.</Bilingual></p>
          </div>
        </section>}
        <div className="registration-photos">
          {uploadLimitsId && <p className="photo-limits" id={uploadLimitsId}>JPEG / PNG · Max {maximumPhotoBytes / 1024 / 1024} MB per photo</p>}
          <div className="upload-list">
            <PhotoInput index={0} prefix={id} required={!local} strictPhotos={privateSubmission} limitsId={uploadLimitsId} maximumPhotoBytes={maximumPhotoBytes} onPhotoChanged={handlePhotoChanged} error={formIssues["photo-1"]} />
            <PhotoInput index={1} prefix={id} required={!local} strictPhotos={privateSubmission} limitsId={uploadLimitsId} maximumPhotoBytes={maximumPhotoBytes} onPhotoChanged={handlePhotoChanged} error={currentPhotoCheck?.error || formIssues["photo-2"]} />
          </div>
        </div>
        {checkingPhoto && (
          <div role="status" className="form-status upload-status">
            <div className="upload-progress-bar" aria-hidden="true" />
            <span>Checking verification photo…</span>
          </div>
        )}
        {(currentPhotoCheck?.error === checkRetry || currentPhotoCheck?.error === photoBusy) &&
          <button type="button" className="text-button" onClick={() => retryPhoto(value => value + 1)}>Retry photo check</button>}
        {showCompetitionFields && (needsProfile || missing?.consent) && <label className="terms">
          <input type="checkbox" name="photoUsageConsent" checked={draft.photoUsageConsent ?? false}
            onChange={(event) => setDraft((current) => ({ ...current, photoUsageConsent: event.target.checked }))} />
          <span><RegistrationText text="I allow RIO Hospital for Women and Children to share my submitted photos on its official social media pages. (optional)" /></span>
        </label>}
        {!awaitingPhotoRetry && (!(official || workflow) || !isReturning) && (
          <>
            <label className="terms">
              <input name="accepted" id={`${id}-accepted`} type="checkbox" required checked={draft.accepted}
                aria-invalid={formIssues.accepted ? true : undefined}
                aria-describedby={formIssues.accepted ? `${id}-accepted-error` : undefined}
                onChange={(event) => {
                  const accepted = event.currentTarget.checked;
                  setDraft((current) => ({ ...current, accepted }));
                }}
              />
              <span><Bilingual tamil={local ? "போட்டி விதிமுறைகளை ஏற்று, இந்த விவரங்களை உள்ளூர்ச் சோதனைத் தரவுத்தளத்தில் சேமிக்க ஒப்புதல் அளிக்கிறேன்."
                : official ? "போட்டி விதிமுறைகளை ஏற்று, போட்டிக்காக எனது விவரங்களையும் புகைப்படங்களையும் சேமிக்க ஒப்புதல் அளிக்கிறேன்."
                : privateSubmission ? "போட்டி விதிமுறைகளை ஏற்று, இந்தப் பாதுகாக்கப்பட்ட சோதனைக்காகச் சோதனை விவரங்களையும் புகைப்படங்களையும் சேமிக்க ஒப்புதல் அளிக்கிறேன்."
                : "போட்டி விதிமுறைகளை ஏற்கிறேன்."}>
                I accept the {legalLinks.terms ? <a href={legalLinks.terms}>terms and conditions</a> : <TermsAndConditionsLink />}{local ? " and consent to saving these details in the local test database." : official ? " and consent to saving my details and photographs for the competition." : privateSubmission ? " and consent to saving these test details and photographs for this protected test." : legalLinks.terms ? "." : " shown in this preview."}<RequiredMark />
              </Bilingual></span>
            </label>
            <FieldError id={`${id}-accepted`} message={formIssues.accepted} />
            {(official || submissionActive) && <><label className="terms">
              <input name="eligible" id={`${id}-eligible`} type="checkbox" required checked={eligible}
                aria-invalid={formIssues.eligible ? true : undefined}
                aria-describedby={formIssues.eligible ? `${id}-eligible-error` : undefined}
                onChange={(event) => setEligible(event.currentTarget.checked)} />
              <span><Bilingual tamil="பெண்களுக்கு மட்டுமே இப்போட்டி என்ற தகுதி விதியைப் பூர்த்திசெய்கிறேன்.">I confirm I meet the women-only eligibility requirement.<RequiredMark /></Bilingual></span>
            </label><FieldError id={`${id}-eligible`} message={formIssues.eligible} /></>}
            <label className="terms">
              <input
                name="adMeasurementConsent"
                id={`${id}-adMeasurementConsent`}
                type="checkbox"
                checked={adConsent}
                onChange={(event) => {
                  const allowed = event.currentTarget.checked;
                  setAdConsent(allowed);
                  applyAdConsentChoice(allowed ? "allowed" : "declined");
                }}
              />
              <span>
                <Bilingual tamil="போட்டிப் பக்க வருகைகளையும் பதிவு நிறைவையும் மெட்டா பிக்சல் மூலம் அளவிட அனுமதிக்கிறேன். தனிப்பட்ட விவரங்கள் அல்லது படங்கள் பகிரப்படாது. (விருப்பம்)">
                  I allow optional campaign measurement via Meta Pixel to measure competition visits and registration completions. No personal details or photos are shared. (optional)
                </Bilingual>{" "}
                <a
                  href={legalLinks.privacy ?? "https://www.facebook.com/privacy/policy/"}
                  target={legalLinks.privacy ? undefined : "_blank"}
                  rel={legalLinks.privacy ? undefined : "noopener noreferrer"}
                >
                  Privacy notice
                </a>
              </span>
            </label>
          </>
        )}
        <div className="form-actions">
          <button type="submit" className="button" disabled={submitting} aria-describedby={previewNote ? previewId : undefined}>
            {submitLabel}
          </button>
        </div>
        </>}
        {error && <p className="form-status" role="alert"><RegistrationText text={error} /></p>}
      </form>
      {recoveryEnabled && (isReturning || registrationUncertain || currentMember?.registered) && !awaitingPhotoRetry && (
        <ReturningCodeRecovery mobile={draft.values.whatsapp} />
      )}
      <button type="button" className="text-button returning" disabled={submitting || awaitingPhotoRetry} onClick={() => {
        changeMode();
      }}>{returning ? "Back to first-time registration" : "Registered? Submit another Kolam"}</button>
    </section>
    </RegistrationLayout>
  );
}
