"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { Bilingual, RegistrationText, tamilFields } from "./registration-copy";
import { TermsAndConditionsLink } from "./competition-rules";
import { competition, instagram, legalLinks, photoGuidelines, registrationFields } from "./content";
import { ParticipantUpdates } from "./participant-updates";
import { useRegistrationDraft, type FieldName, type PhotoSelection } from "./registration-draft";
import { retryPhotoRequest } from "./photo-upload-retry";
import { checkCopyThenOriginal, createPersonCheckCopy } from "../lib/person-check-copy";
import { PhotoUploadTooSlow, sendPhotoUpload } from "../lib/photo-upload";
import { createLeadTracker, hasAdTrackingConsent } from "../lib/meta-pixel";
import { writeThankYouConfirmation } from "../lib/thank-you-handoff";
import { clearVerificationIssues, isReturningVerificationPending, matchesVerifiedMember, resolveDuplicateRegistrationError } from "../lib/returning-lookup";
import { clearRegistrationRecovery, readRegistrationRecovery, writeRegistrationRecovery } from "../lib/mobile-registration-recovery";
import { arePhotoFilesIdentical, createPhotoThumbnail } from "../lib/photo-thumbnail";

const previousPhotoLimit = 5 * 1024 * 1024;
const revisedPhotoLimit = 20 * 1024 * 1024;
const participantIdPattern = /^RIO(?:00[1-9]|0[1-9][0-9]|[1-9][0-9]{2,18}|-[0-9a-f-]{36})$/;
type EntryContext = { competitionId: string; roundId: string };
const entryIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const profileFields = ["fullName", "locality", "address"] as const;
const weeklyLimitMessage = "Submission limit reached. Check the competition schedule.";
type FormIssues = Partial<Record<FieldName | "accepted" | "eligible" | "instagramConfirmed" | "registrationId" | "photo-1" | "photo-2", string>>;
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
  const thumbnailRequestRef = useRef(0);

  useEffect(() => {
    const field = input.current;
    if (!field) return;
    const transfer = new DataTransfer();
    if (selection?.file) transfer.items.add(selection.file);
    field.files = transfer.files;
  }, [selection]);

  function updateSelection(next?: PhotoSelection, failedUrl?: string) {
    if (!failedUrl) {
      thumbnailRequestRef.current += 1;
      onPhotoChanged?.(index);
    }
    setDraft((current) => {
      if (failedUrl && current.photos[index]?.url !== failedUrl) return current;
      const photos: typeof current.photos = [...current.photos];
      photos[index] = next;
      return { ...current, photos };
    });
  }

  function handleFileSelected(file: File) {
    if (strictPhotos) {
      const issue = privatePhotoIssue(file, maximumPhotoBytes);
      if (issue) {
        updateSelection({ error: issue });
        return;
      }
    } else if (!file.type.startsWith("image/")) {
      updateSelection({ error: "Choose an image file." });
      return;
    }

    const requestId = ++thumbnailRequestRef.current;
    onPhotoChanged?.(index);
    setDraft((current) => {
      const photos: typeof current.photos = [...current.photos];
      photos[index] = { file, url: "" };
      return { ...current, photos };
    });

    void createPhotoThumbnail(file).then((thumbUrl) => {
      if (thumbnailRequestRef.current !== requestId) {
        URL.revokeObjectURL(thumbUrl);
        return;
      }
      setDraft((current) => {
        if (current.photos[index]?.file !== file) {
          URL.revokeObjectURL(thumbUrl);
          return current;
        }
        const photos: typeof current.photos = [...current.photos];
        photos[index] = { file, url: thumbUrl };
        return { ...current, photos };
      });
    });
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
              handleFileSelected(file);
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

async function uploadTarget(): Promise<{ url: string; headers: Record<string, string> }> {
  const path = "/api/private-test/submissions";
  if (process.env.NEXT_PUBLIC_RIO_HOSTED_DEMO !== "true") return { url: path, headers: {} };
  const status = await fetch("/api/private-test/status", { cache: "no-store", signal: AbortSignal.timeout(10_000) });
  const payload = await readJsonSafely(status);
  if (!status.ok || typeof payload?.uploadOrigin !== "string" || typeof payload.uploadTicket !== "string") {
    throw new Error("Demo upload authorization unavailable");
  }
  const origin = new URL(payload.uploadOrigin);
  if (origin.protocol !== "https:" || origin.origin !== payload.uploadOrigin) throw new Error("Invalid demo upload origin");
  return { url: origin.origin + path, headers: { "X-RIO-Demo-Ticket": payload.uploadTicket } };
}

const registrationUnconfirmed = "We could not confirm your registration. Try again. If your number is already registered and you did not receive a code, request code recovery below.";
const uploadUnconfirmed = "We could not confirm that your entry was submitted. Both photos are still selected. Retry the upload to confirm.";
const uploadTooSlow = "Your connection was too slow to send both photos within five minutes. They are still selected. Move to a stronger signal or Wi-Fi, then retry the upload.";
const checkRetry = "Could not verify this photo. Retry or choose a clearer Person with Kolam photo.";
const photoBusy = "Photo uploads are busy. Your photos are still selected. Wait a moment and retry.";
const hostedPhotoGateway = process.env.NEXT_PUBLIC_RIO_HOSTED_DEMO === "true";

async function checkSelectedPhotos(main: File | undefined, person: File, signal: AbortSignal) {
  if (main && await arePhotoFilesIdentical(main, person)) {
    return "Choose two different photos.";
  }
  const check = (photo: Blob) => retryPhotoRequest(async () => {
    const target = await uploadTarget();
    return sendPhotoUpload({ url: target.url + "?check=person", headers: { ...target.headers, "Content-Type": photo.type }, body: photo, signal });
  }, { signal, crossOrigin: hostedPhotoGateway });
  const { response, payload: result } = await checkCopyThenOriginal(person, await createPersonCheckCopy(person), check);
  if (response.status === 204) return "";
  if (response.status === 429) return photoBusy;
  return result?.code === "PERSON_NOT_DETECTED" ? "No person detected. Please upload a photo of yourself with your Kolam." : checkRetry;
}

function RegistrationLayout({ introduction, children, credentials, participantId }: {
  introduction: ReactNode;
  children: ReactNode;
  credentials?: { whatsapp: string; registrationId: string };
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
  const hydrated = useSyncExternalStore(() => () => {}, () => true, () => false);
  const router = useRouter();
  const { returning, toggleMode, clearDrafts, draft, setDraft } = useRegistrationDraft();
  const [sessionRecoveryId, setSessionRecoveryId] = useState<string | undefined>(undefined);
  const [privateTestActive, setPrivateTestActive] = useState(false);
  const [workflow, setWorkflow] = useState(false);
  const [indianMobiles, setIndianMobiles] = useState(false);
  const [maximumPhotoBytes, setMaximumPhotoBytes] = useState(previousPhotoLimit);
  const [registrationId, setRegistrationId] = useState("");
  const [dayRefresh, refreshDay] = useState(0);
  const [member, setMember] = useState<{ mobile: string; registrationId: string; finalEligible?: boolean; allowance?: "DAILY" | "FINAL_ONCE"; week: number; remaining: number | null; registered: boolean; publicId?: string;
    missingProfile?: MissingProfile; context?: EntryContext }>();
  const [clientWorkflow, setClientWorkflow] = useState(false);
  const [receipt, setReceipt] = useState<{ week: number; remaining: number; returning: boolean; final: boolean }>();
  const [lookupError, setLookupError] = useState<{ mobile: string; registrationId: string; message: string; reason?: string }>();
  const [eligible, setEligible] = useState(false);
  const [formIssues, setFormIssues] = useState<FormIssues>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitPhase, setSubmitPhase] = useState<"idle" | "registering" | "uploading" | "retrying">("idle");
  const [uploadPercent, setUploadPercent] = useState(0);
  const [publicId, setPublicId] = useState<string>();
  const [registeredParticipantId, setRegisteredParticipantId] = useState<string>();
  const [submissionId, setSubmissionId] = useState<string>();
  const [error, setError] = useState("");
  const [duplicateRegistered, setDuplicateRegistered] = useState(false);
  const submissionLock = useRef<"idle" | "saving" | "saved">("idle");
  const lookupSequenceRef = useRef(0);
  const registeredParticipantRef = useRef<string | undefined>(undefined);
  const participantProof = useRef<{ mobile: string; registrationId: string; code?: string; context?: EntryContext } | undefined>(undefined);
  const uploadIdempotencyKeyRef = useRef<string | undefined>(undefined);
  const heading = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const errorSummaryRef = useRef<HTMLDivElement>(null);
  const focusInvalid = useRef(false);
  const confirmation = useRef<HTMLElement>(null);
  const confirmationHeading = useRef<HTMLHeadingElement>(null);
  const leadTracker = useRef(
    createLeadTracker({
      hasConsent: () =>
        typeof window !== "undefined" &&
        hasAdTrackingConsent((key) => localStorage.getItem(key), {
          origin: window.location.origin,
          pathname: window.location.pathname,
        }),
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
  const isReturning = returning;
  const trimmedRegistrationId = registrationId.trim().toUpperCase();
  const lookupRegistrationId = returning && participantIdPattern.test(trimmedRegistrationId) ? trimmedRegistrationId : "";
  const verifiedMember = matchesVerifiedMember(member, { mobile, registrationId: lookupRegistrationId });
  const finalEligibilityMessage = "Only published shortlisted participants may enter the final round.";
  const finalAllowanceMessage = "Each shortlisted participant can submit only one Kolam entry during the entire final round.";
  const finalSubmittedMessage = "You have already submitted your final-round entry.";
  const showEntryFields = !finalOpen || (isReturning && verifiedMember?.finalEligible === true && (verifiedMember.remaining ?? 0) > 0);
  const limitReachedMessage = verifiedMember?.allowance === "DAILY"
    ? "You already submitted an entry today. Your allowance resets at midnight IST."
    : verifiedMember?.allowance === "FINAL_ONCE" ? finalSubmittedMessage : weeklyLimitMessage;
  const activeLookupError = lookupError?.mobile === mobile && lookupError?.registrationId === lookupRegistrationId ? lookupError : undefined;
  const submissionWindowClosed = competitionOpen === false && !(finalOpen && isReturning);
  const checkingMobile = isReturningVerificationPending({
    submissionWindowClosed,
    workflow,
    mobile,
    isReturning,
    lookupRegistrationId,
    hasVerifiedMember: Boolean(verifiedMember),
    hasLookupError: Boolean(activeLookupError),
    registeredParticipantId,
    publicId,
  });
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
    const timer = window.setTimeout(() => {
      const saved = readRegistrationRecovery(window.sessionStorage);
      if (saved) setSessionRecoveryId(saved.publicId);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!submitting && error) {
      (errorSummaryRef.current ?? partialConfirmation.current)?.focus();
    }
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
    if (submissionWindowClosed || !workflow || !mobile || (isReturning && !lookupRegistrationId) || registeredParticipantId || publicId) return;
    const sequence = ++lookupSequenceRef.current;
    const controller = new AbortController();
    const report = (message: string, reason?: string) => {
      if (!controller.signal.aborted && lookupSequenceRef.current === sequence) {
        setLookupError({ mobile, registrationId: lookupRegistrationId, message, reason });
      }
    };
    const timer = setTimeout(async () => {
      try {
        const response = await fetch("/api/private-test/member-status", {
          method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
          body: JSON.stringify({ whatsapp: mobile, ...(isReturning && lookupRegistrationId ? { registrationId: lookupRegistrationId } : {}) }),
        });
        const result = await readJsonSafely(response);
        if (controller.signal.aborted || lookupSequenceRef.current !== sequence) return;
        if (response.status === 401 && result?.code === "PARTICIPANT_AUTH_REQUIRED") {
          report("Check your Registration ID and registered mobile number.", result.code);
          return;
        }
        if (!response.ok || !result || typeof result.week !== "number" || typeof result.registered !== "boolean" ||
            !(result.remaining === null || typeof result.remaining === "number")) {
          report(typeof result?.message === "string" ? result.message : "We could not check your mobile number and current week.",
            typeof result?.code === "string" ? result.code : undefined);
          return;
        }
        const resolvedPublicId = typeof result.publicId === "string" && participantIdPattern.test(result.publicId) ? result.publicId : undefined;
        setLookupError(undefined);
        setFormIssues((current) => clearVerificationIssues(current));
        const requirements = result.missingProfile as Partial<MissingProfile> | undefined;
        const missingProfile = requirements ? { address: requirements.address === true, instagram: requirements.instagram === true,
          consent: requirements.consent === true } : undefined;
        const context = typeof result.competitionId === "string" && entryIdPattern.test(result.competitionId) &&
          typeof result.roundId === "string" && entryIdPattern.test(result.roundId) ? { competitionId:result.competitionId,roundId:result.roundId } : undefined;
        setMember({ mobile, registrationId: lookupRegistrationId, finalEligible: typeof result.finalEligible === "boolean" ? result.finalEligible : undefined,
          allowance: result.allowance === "DAILY" || result.allowance === "FINAL_ONCE" ? result.allowance : undefined, week:result.week,remaining:result.remaining,registered:result.registered,publicId:resolvedPublicId,missingProfile,context });
      } catch {
        report("The private registration service is unavailable. Try again shortly.");
      }
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [submissionWindowClosed, workflow, mobile, isReturning, lookupRegistrationId, registeredParticipantId, publicId, dayRefresh]);

  function changeMode() {
    toggleMode();
    setMember(undefined);
    setLookupError(undefined);
    setRegistrationId("");
    setFormIssues({});
    setError("");
    setDuplicateRegistered(false);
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
          registeredParticipantRef.current = verifiedMember.publicId;
          setRegisteredParticipantId(verifiedMember.publicId);
          participantProof.current = { mobile: verifiedMember.mobile, registrationId: verifiedMember.publicId, context: verifiedMember.context };
        } else {
          setSubmitPhase("registering");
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
            setError(registrationUnconfirmed);
            return;
          }
          const regResult = await readJsonSafely(regResponse);
          const newCode = typeof regResult?.returningCode === "string" ? regResult.returningCode : "";
          const registered = regResponse.status === 201 && typeof regResult?.publicId === "string" &&
            participantIdPattern.test(regResult.publicId);
          if (registered && typeof regResult?.publicId === "string") {
            registeredParticipantRef.current = regResult.publicId;
            setRegisteredParticipantId(regResult.publicId);
            writeRegistrationRecovery(regResult.publicId, typeof window !== "undefined" ? window.sessionStorage : undefined);
            setSessionRecoveryId(undefined);
            participantProof.current = {
              mobile: values.whatsapp ?? "",
              registrationId: regResult.publicId,
              ...(newCode ? { code: newCode } : {}),
              context: verifiedMember?.context,
            };
            uploadIdempotencyKeyRef.current ??= crypto.randomUUID();
          } else if (regResponse.status === 422 && regResult?.fields && typeof regResult.fields === "object") {
            showBackendIssues(regResult.fields);
            return;
          } else if (regResult?.code === "ROUND_CLOSED") {
            setError(registrationClosedMessage);
            return;
          } else {
            const duplicate = resolveDuplicateRegistrationError({
              status: regResponse.status,
              code: typeof regResult?.code === "string" ? regResult.code : undefined,
              workflow,
            });
            if (duplicate) {
              if (workflow) {
                setMember((current) => current && current.mobile === mobile ? { ...current, registered: true, remaining: null } : current);
              }
              setDuplicateRegistered(duplicate.showReturningAction);
              setError(duplicate.message);
              return;
            }
            if (regResponse.ok || regResponse.status >= 500) {
              setError(registrationUnconfirmed);
              return;
            }
            if (typeof regResult?.message === "string") {
              setError(regResult.message);
              return;
            }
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
          setUploadPercent(0);
          return sendPhotoUpload({
            url: target.url,
            headers: {
              ...target.headers,
              "Idempotency-Key": idempotencyKey,
              ...(proof ? {
                "X-RIO-Participant-Id": proof.registrationId,
                ...(proof.code ? { "X-RIO-Participant-Code": proof.code } : {}),
                "X-RIO-Participant-Mobile": proof.mobile,
                ...(proof.context ? { "X-RIO-Competition":proof.context.competitionId,
                  "X-RIO-Round":proof.context.roundId } : {}),
              } : {}),
            },
            body,
            onProgress: setUploadPercent,
          });
        }
        ({ response: uploadResponse, payload: uploadResult } = await retryPhotoRequest(send, {
          crossOrigin: hostedPhotoGateway, onWait: waiting => setSubmitPhase(waiting ? "retrying" : "uploading"),
        }));
      } catch (failure) {
        setError(failure instanceof PhotoUploadTooSlow ? uploadTooSlow : uploadUnconfirmed);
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
        const weekValue = typeof uploadResult.week === "number" ? uploadResult.week : undefined;
        const remainingValue = typeof uploadResult.remaining === "number" ? uploadResult.remaining : undefined;
        const isFinalEntry = Boolean(finalOpen && verifiedMember?.allowance === "FINAL_ONCE");
        writeThankYouConfirmation(
          {
            publicId: registeredParticipantRef.current,
            submissionId: confirmedId,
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
        clearDrafts();
        clearRegistrationRecovery(typeof window !== "undefined" ? window.sessionStorage : undefined);
        setSessionRecoveryId(undefined);
        setRegistrationId("");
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
        const regIdInput = form.elements.namedItem("registrationId");
        const enteredId = regIdInput instanceof HTMLInputElement ? regIdInput.value.trim().toUpperCase() : "";
        if (!participantIdPattern.test(enteredId)) issues.registrationId = "Enter your Registration ID (for example, RIO001).";
        else if (!editing && activeLookupError?.reason === "PARTICIPANT_AUTH_REQUIRED") {
          issues.registrationId = activeLookupError.message;
        } else if (!editing && (enteredId !== lookupRegistrationId || (!verifiedMember?.publicId && !activeLookupError))) {
          issues.registrationId = "Wait for your Registration ID to be verified, then submit again.";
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
    if (submissionLock.current !== "idle" || checkingMobile) return;
    setError("");
    setDuplicateRegistered(false);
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
          <dt><RegistrationText text="Registration ID" /></dt>
          <dd>{publicId}</dd>
          <dt><RegistrationText text="Submission ID" /></dt>
          <dd>{submissionId}</dd>
        </dl>
        <p><RegistrationText text="Save your submission ID." /></p>
        {workflow && (receipt?.remaining ?? 0) > 0 && <button type="button" className="button secondary" onClick={() => {
          if (!returning) toggleMode();
          setRegistrationId("");
          setLookupError(undefined);
          participantProof.current = undefined;
          setMember(undefined);
          setFormIssues({});
          setPublicId(undefined);
          setSubmissionId(undefined);
          setRegisteredParticipantId(undefined);
          setReceipt(undefined);
          registeredParticipantRef.current = undefined;
          uploadIdempotencyKeyRef.current = undefined;
          submissionLock.current = "idle";
        }}>Submit another entry</button>}
      </section></RegistrationLayout>
    );
  }

  if (submitting) return (
    <RegistrationLayout introduction={children}><section className="registration registration-confirmation" id={id} aria-busy="true" aria-labelledby={headingId}>
      <h2 id={headingId}>Submitting…</h2>
      {submitPhase === "uploading" && uploadPercent < 100
        ? <div className="upload-progress">
          <progress max={100} value={uploadPercent} aria-label="Photo upload progress" />
          <span aria-hidden="true">{uploadPercent}%</span>
        </div>
        : <div className="upload-progress-bar" aria-hidden="true" />}
      <p role="status" className="form-status">{submitPhase === "registering" || local ? "Saving your registration details…"
        : submitPhase === "retrying" ? "Photo uploads are busy. Retrying your photos automatically…" : uploadPercent < 100
          ? "Uploading both photos securely. Keep this page open. A slow connection may take a few minutes…"
          : "Photos sent. Confirming your entry…"}</p>
      {registeredParticipantId && (
        <div className="registration-reference">
          <p><RegistrationText text="Registration ID" /> <strong>{registeredParticipantId}</strong></p>
        </div>
      )}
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
      credentials={isReturning && lookupRegistrationId && verifiedMember?.registered ? { whatsapp: mobile, registrationId: lookupRegistrationId } : undefined}>
    <section className="registration registration-entry" id={id} aria-labelledby={headingId}>
      <h2 ref={heading} id={headingId} tabIndex={-1}><RegistrationText text={isReturning ? "Submit Another Kolam" : "Register for the Competition"} /></h2>
      {!isReturning && !registeredParticipantId && sessionRecoveryId && (
        <div className="registration-reference" role="status">
          <p>
            <Bilingual tamil={`உங்கள் பதிவு (${sessionRecoveryId}) இந்த உலாவியில் சேமிக்கப்பட்டுள்ளது. புகைப்படங்களைப் பதிவேற்ற உங்கள் வாட்ஸ்அப் எண்ணுடன் தொடரவும்.`}>
              Your registration ({sessionRecoveryId}) was saved earlier in this browser session. Continue with your registered WhatsApp number to upload your photos.
            </Bilingual>
          </p>
          <div className="form-actions">
            <button type="button" className="button secondary" onClick={() => {
              if (!returning) toggleMode();
              setRegistrationId(sessionRecoveryId);
              setSessionRecoveryId(undefined);
              setLookupError(undefined);
              setError("");
            }}>Continue with {sessionRecoveryId}</button>
            <button type="button" className="text-button" onClick={() => {
              clearRegistrationRecovery(window.sessionStorage);
              setSessionRecoveryId(undefined);
            }}>Dismiss</button>
          </div>
        </div>
      )}
      {finalOpen && <p className="form-status"><RegistrationText text={finalEligibilityMessage} /></p>}
      {previewNote && <p className="preview-note" id={previewId}>{previewNote}</p>}
      <form ref={formRef} key={returning ? "repeat" : "new"} aria-labelledby={headingId} autoComplete="off" noValidate
        onChange={(event) => {
          const field = (event.target as HTMLElement).id.slice(id.length + 1) as keyof FormIssues;
          if (field === "whatsapp" && duplicateRegistered) setDuplicateRegistered(false);
          if (!formIssues[field] || field === "photo-1" || field === "photo-2") return;
          const form = event.currentTarget;
          const issue = collectIssues(form, readRegistrationProfile(form), true)[field];
          if (issue) setFormIssues((current) => ({ ...current, [field]: issue }));
          else clearIssue(field);
        }} onSubmit={submit}>
        {(!finalOpen || isReturning) && !awaitingPhotoRetry && <div className="form-grid">
          {(official || workflow) && isReturning && <div className="field full">
            <label htmlFor={`${id}-registrationId`}><Bilingual tamil="பதிவு எண்">Registration ID <RequiredMark /></Bilingual></label>
            <input id={`${id}-registrationId`} name="registrationId" type="text" value={registrationId} required autoComplete="off" maxLength={22}
              placeholder="RIO001" aria-invalid={formIssues.registrationId ? true : undefined}
              aria-describedby={formIssues.registrationId ? `${id}-registrationId-error` : undefined}
              onChange={(event) => {
                setRegistrationId(event.target.value);
                setLookupError(undefined);
                setError("");
                clearIssue("registrationId");
              }} />
            <FieldError id={`${id}-registrationId`} message={formIssues.registrationId} />
          </div>}
          {fields.map((field) => <RegistrationField key={field} field={field} prefix={id}
            indianMobiles={official || indianMobiles} returning={isReturning} error={formIssues[field]} />)}
        </div>}
        {checkingMobile && <p className="form-status" role="status">Checking entry availability…</p>}
        {!submissionWindowClosed && workflow && isReturning && (!lookupRegistrationId || !mobile) && !awaitingPhotoRetry && (
          <p className="form-status" role="status"><RegistrationText text="Enter your Registration ID and registered WhatsApp number to check entry availability." /></p>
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
          </>
        )}
        <div className="form-actions">
          <button type="submit" className="button" disabled={!hydrated || submitting || Boolean(checkingMobile)} aria-describedby={previewNote ? previewId : undefined}>
            {checkingMobile ? "Verifying Registration…" : submitLabel}
          </button>
        </div>
        </>}
        {(error || Object.keys(formIssues).length > 0) && (
          <div ref={errorSummaryRef} className="form-status" role="alert" tabIndex={-1}>
            {error ? (
              <>
                <p><RegistrationText text={error} /></p>
                {duplicateRegistered && workflow && !returning && (
                  <div className="form-actions">
                    <button type="button" className="button" onClick={() => {
                      changeMode();
                    }}>
                      <RegistrationText text="Submit Another Kolam" />
                    </button>
                  </div>
                )}
                {registeredParticipantId && (
                  <p>
                    <Bilingual tamil={`உங்கள் பதிவு எண் ${registeredParticipantId} சேமிக்கப்பட்டுள்ளது. மேலே உள்ள Retry Photo Upload பொத்தானை அழுத்தவும் அல்லது உங்கள் பதிவு எண் மற்றும் வாட்ஸ்அப் எண்ணுடன் 'Submit Another Kolam' வழியாக முயற்சிக்கவும்.`}>
                      Your Registration ID ({registeredParticipantId}) is saved. Tap Retry Photo Upload above, or use Submit Another Kolam with your Registration ID and registered WhatsApp number.
                    </Bilingual>
                  </p>
                )}
              </>
            ) : (
              <p><RegistrationText text="Check the highlighted fields above and try submitting again." /></p>
            )}
          </div>
        )}
      </form>
      <button type="button" className="text-button returning" disabled={submitting || awaitingPhotoRetry} onClick={() => {
        changeMode();
      }}>{returning ? "Back to first-time registration" : "Registered? Submit another Kolam"}</button>
    </section>
    </RegistrationLayout>
  );
}
