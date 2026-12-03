"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { competition, legalLinks, photoGuidelines, registrationFields } from "./content";
import { useRegistrationDraft, type FieldName, type PhotoSelection } from "./registration-draft";

const maximumPhotoBytes = 5 * 1024 * 1024;
const maximumCombinedPhotoBytes = 10.5 * 1024 * 1024;
const participantIdPattern = /^RIO-[0-9a-f-]{36}$/;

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

function RegistrationField({ field, prefix }: { field: FieldName; prefix: string }) {
  const { returning, draft, setDraft } = useRegistrationDraft();
  const { label, required, type } = registrationFields[field];
  const id = `${prefix}-${field}`;
  const value = draft.values[field] ?? "";

  function setWhitespaceValidity(input: HTMLInputElement | HTMLTextAreaElement | null) {
    input?.setCustomValidity(required && value && !value.trim() ? "Enter a value." : "");
  }

  function updateValue(event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) {
    const nextValue = event.currentTarget.value;
    setDraft((current) => ({ ...current, values: { ...current.values, [field]: nextValue } }));
  }

  return (
    <div className={field === "address" || returning ? "field full" : "field"}>
      <label htmlFor={id}>{returning ? "Registered WhatsApp Number" : label}{required ? <RequiredMark /> : <span> (optional)</span>}</label>
      {field === "address" ? (
        <textarea ref={setWhitespaceValidity} id={id} required={required} rows={2} value={value} onChange={updateValue} />
      ) : (
        <input
          ref={setWhitespaceValidity} id={id} required={required} type={type} value={value} onChange={updateValue}
          min={field === "age" ? competition.minimumAge : undefined}
          step={field === "age" ? 1 : undefined}
          inputMode={field === "age" ? "numeric" : field === "whatsapp" ? "tel" : undefined}
          pattern={field === "whatsapp" ? "\\+?[0-9][0-9\\s\\-]*" : undefined}
          title={field === "whatsapp" ? "Enter a phone number using digits, spaces, or a leading +." : undefined}
        />
      )}
    </div>
  );
}

function PhotoInput({
  index, prefix, required, strictPhotos, onPhotoChanged,
}: {
  index: 0 | 1; prefix: string; required: boolean; strictPhotos: boolean; onPhotoChanged?: () => void;
}) {
  const { draft, setDraft } = useRegistrationDraft();
  const guide = photoGuidelines[index];
  const id = `${prefix}-photo-${index + 1}`;
  const selection = draft.photos[index];
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const field = input.current;
    if (!field) return;
    const transfer = new DataTransfer();
    if (selection?.file) transfer.items.add(selection.file);
    field.files = transfer.files;
    field.setCustomValidity(required ? selection?.error ?? "" : "");
  }, [selection, required]);

  function updateSelection(next?: PhotoSelection, failedUrl?: string) {
    if (!failedUrl) onPhotoChanged?.();
    setDraft((current) => {
      if (failedUrl && current.photos[index]?.url !== failedUrl) return current;
      const photos: typeof current.photos = [...current.photos];
      photos[index] = next;
      return { ...current, photos };
    });
  }

  function validateSelectedFile(file: File): PhotoSelection {
    if (strictPhotos) {
      if (file.type !== "image/jpeg" && file.type !== "image/png") {
        return { error: "Choose a JPEG or PNG photograph." };
      }
      if (file.size === 0 || file.size > maximumPhotoBytes) {
        return { error: "Each photograph must be non-empty and 5 MB or smaller." };
      }
      return { file, url: URL.createObjectURL(file) };
    }
    return file.type.startsWith("image/")
      ? { file, url: URL.createObjectURL(file) }
      : { error: "Choose an image file." };
  }

  return (
    <div className="upload">
      <label htmlFor={id}>Photograph {index + 1} · {guide.title}{required && <RequiredMark />}</label>
      <span className="sr-only" id={`${id}-hint`}>{guide.summary}</span>
      <div className="file-picker">
        <span className="file-button" aria-hidden="true">{selection?.file ? "Replace" : "Choose file"}</span>
        <span className="file-name" aria-hidden="true">{selection?.file?.name ?? "No file chosen"}</span>
        <input
          ref={input} id={id} type="file" accept={strictPhotos ? "image/jpeg,image/png" : "image/*"} required={required}
          aria-describedby={`${id}-hint${selection?.error ? ` ${id}-error` : ""}`} aria-invalid={selection?.error ? true : undefined}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            if (!file) return;
            updateSelection(validateSelectedFile(file));
          }}
        />
      </div>
      {selection?.error && <p className="field-error" id={`${id}-error`} role="alert">{selection.error}</p>}
      {selection?.url && (
        <div className="upload-preview">
          <Image unoptimized src={selection.url} alt={`Local preview of ${guide.title}`} width={68} height={48}
            onError={() => updateSelection({ error: "This image cannot be displayed. Please choose another file." }, selection.url)}
          />
          <button type="button" className="text-button" onClick={() => {
            updateSelection();
            input.current?.focus();
          }}>Remove photograph {index + 1}</button>
        </div>
      )}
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

export function Registration({ id }: { id: "registration" }) {
  const { returning, toggleMode, draft, setDraft } = useRegistrationDraft();
  const [privateTestActive, setPrivateTestActive] = useState(false);
  const [checkedDraft, setCheckedDraft] = useState<typeof draft>();
  const [eligible, setEligible] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitPhase, setSubmitPhase] = useState<"idle" | "registering" | "uploading">("idle");
  const [publicId, setPublicId] = useState<string>();
  const [registeredParticipantId, setRegisteredParticipantId] = useState<string>();
  const [submissionId, setSubmissionId] = useState<string>();
  const [error, setError] = useState("");
  const submissionLock = useRef<"idle" | "saving" | "saved">("idle");
  const registeredParticipantRef = useRef<string | undefined>(undefined);
  const uploadIdempotencyKeyRef = useRef<string | undefined>(undefined);
  const form = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const confirmation = useRef<HTMLElement>(null);
  const confirmationHeading = useRef<HTMLHeadingElement>(null);
  const partialConfirmation = useRef<HTMLDListElement>(null);
  const fields = returning ? (["whatsapp"] as const) : Object.keys(registrationFields) as FieldName[];
  const headingId = `${id}-heading`;
  const previewId = `${id}-preview`;
  const local = Boolean(registrationUrl && !returning);
  const privateSubmission = Boolean(privateTestActive && !local && !returning);
  const submissionActive = local || privateSubmission;

  useEffect(() => {
    if (!privateTestBuild || registrationUrl) return;
    if (window.location.protocol !== "http:" || !["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname)) {
      return;
    }
    const controller = new AbortController();
    fetch("/api/private-test/status", { cache: "no-store", signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: unknown) => {
        if (payload && typeof payload === "object" && (payload as { enabled?: unknown }).enabled === true) {
          setPrivateTestActive(true);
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

  function handlePhotoChanged() {
    if (privateSubmission) {
      uploadIdempotencyKeyRef.current = crypto.randomUUID();
    }
  }

  async function submitLocalRegistration() {
    if (!registrationUrl) return;
    const { values, accepted } = draft;
    const phone = values.whatsapp?.trim().replace(/[\s()-]/g, "") ?? "";
    if (!/^(?:\d{10}|\+[1-9]\d{7,14})$/.test(phone)) {
      setError("Enter a 10-digit Indian number or an international number with its + country code.");
      document.getElementById(`${id}-whatsapp`)?.focus();
      return;
    }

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
        const errorFields = result.fields as Record<string, unknown>;
        const firstField = [...fields, "accepted", "eligible"].find((field) => typeof errorFields[field] === "string");
        setError(firstField ? String(errorFields[firstField]) : "Check your registration details.");
        if (firstField) document.getElementById(`${id}-${firstField}`)?.focus();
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

  async function submitPrivateIntegration() {
    const { values, accepted, photos } = draft;
    if (!registeredParticipantRef.current) {
      const phone = values.whatsapp?.trim().replace(/[\s()-]/g, "") ?? "";
      if (!/^(?:\d{10}|\+[1-9]\d{7,14})$/.test(phone)) {
        setError("Enter a 10-digit Indian number or an international number with its + country code.");
        document.getElementById(`${id}-whatsapp`)?.focus();
        return;
      }
    }

    const [kolam, verification] = photos;
    if (!kolam?.file || kolam.error) {
      setError(kolam?.error ?? "Select a valid JPEG or PNG photograph of your Kolam.");
      document.getElementById(`${id}-photo-1`)?.focus();
      return;
    }
    if (!verification?.file || verification.error) {
      setError(verification?.error ?? "Select a valid JPEG or PNG photograph of you with your Kolam.");
      document.getElementById(`${id}-photo-2`)?.focus();
      return;
    }
    if (kolam.file.size + verification.file.size > maximumCombinedPhotoBytes) {
      setError("Combined photograph size is too large. Keep both photos under 10.5 MB total.");
      document.getElementById(`${id}-photo-1`)?.focus();
      return;
    }

    submissionLock.current = "saving";
    setSubmitting(true);
    try {
      if (!registeredParticipantRef.current) {
        setSubmitPhase("registering");
        let regResponse: Response;
        try {
          regResponse = await fetch("/api/private-test/registrations", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ...values, age: Number(values.age), accepted, eligible }),
            signal: AbortSignal.timeout(12_000),
          });
        } catch {
          setError("Could not confirm registration. Verify the private adapter and backend are running and try again.");
          return;
        }
        const regResult = await readJsonSafely(regResponse);
        if (regResponse.status === 201 && typeof regResult?.publicId === "string" &&
            participantIdPattern.test(regResult.publicId)) {
          registeredParticipantRef.current = regResult.publicId;
          setRegisteredParticipantId(regResult.publicId);
          uploadIdempotencyKeyRef.current ??= crypto.randomUUID();
        } else if (regResponse.status === 422 && regResult?.fields && typeof regResult.fields === "object") {
          const errorFields = regResult.fields as Record<string, unknown>;
          const firstField = [...fields, "accepted", "eligible"].find((field) => typeof errorFields[field] === "string");
          setError(firstField ? String(errorFields[firstField]) : "Check your registration details.");
          if (firstField) document.getElementById(`${id}-${firstField}`)?.focus();
          return;
        } else if (regResponse.status === 409) {
          setError("This WhatsApp number is already registered. Returning-participant verification is not available yet.");
          return;
        } else if (typeof regResult?.message === "string") {
          setError(regResult.message);
          return;
        } else {
          setError("Registration is temporarily unavailable. Please try again.");
          return;
        }
      }

      setSubmitPhase("uploading");
      const idempotencyKey = uploadIdempotencyKeyRef.current ?? crypto.randomUUID();
      uploadIdempotencyKeyRef.current = idempotencyKey;
      const body = new FormData();
      body.append("publicId", registeredParticipantRef.current);
      body.append("kolam", kolam.file);
      body.append("verification", verification.file);

      let uploadResponse: Response;
      try {
        uploadResponse = await fetch("/api/private-test/submissions", {
          method: "POST",
          headers: { "Idempotency-Key": idempotencyKey },
          body,
          signal: AbortSignal.timeout(30_000),
        });
      } catch {
        setError("Photo upload did not complete. Your registration is saved—retry uploading your photographs without registering again.");
        partialConfirmation.current?.focus();
        return;
      }

      const uploadResult = await readJsonSafely(uploadResponse);
      if ((uploadResponse.status === 201 || uploadResponse.status === 200) &&
          typeof uploadResult?.publicId === "string" && uploadResult.publicId.startsWith("RIO-")) {
        submissionLock.current = "saved";
        setSubmissionId(uploadResult.publicId);
        setPublicId(registeredParticipantRef.current);
        setDraft({ values: {}, photos: [], accepted: false });
        setEligible(false);
        return;
      }

      if (uploadResult?.code === "UPLOAD_KEY_CONFLICT") {
        uploadIdempotencyKeyRef.current = crypto.randomUUID();
      }
      setError(
        typeof uploadResult?.message === "string"
          ? uploadResult.message
          : "Photo upload did not complete. Your registration is saved—retry uploading your photographs without registering again.",
      );
      partialConfirmation.current?.focus();
    } finally {
      if (submissionLock.current === "saving") submissionLock.current = "idle";
      setSubmitting(false);
      setSubmitPhase("idle");
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!submissionActive || submissionLock.current !== "idle") return;
    setCheckedDraft(undefined);
    setError("");
    if (local) await submitLocalRegistration();
    else if (privateSubmission) await submitPrivateIntegration();
  }

  if (local && publicId) {
    return (
      <section ref={confirmation} className="registration registration-confirmation" id={id} aria-labelledby={headingId}>
        <h2 ref={confirmationHeading} id={headingId} tabIndex={-1}>Thank you for registering!</h2>
        <p>Your registration was successful. No competition entry was submitted.</p>
        <dl className="registration-reference">
          <dt>Participant ID</dt>
          <dd>{publicId}</dd>
        </dl>
        <p>Please keep your participant ID for future reference.</p>
      </section>
    );
  }

  if (privateSubmission && publicId && submissionId) {
    return (
      <section ref={confirmation} className="registration registration-confirmation" id={id} aria-labelledby={headingId}>
        <h2 ref={confirmationHeading} id={headingId} tabIndex={-1}>Thank you for registering!</h2>
        <p>Your participant registration and two Kolam photographs were submitted.</p>
        <dl className="registration-reference">
          <dt>Participant ID</dt>
          <dd>{publicId}</dd>
          <dt>Submission ID</dt>
          <dd>{submissionId}</dd>
        </dl>
        <p>Please keep both references for future use.</p>
      </section>
    );
  }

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
    <section className="registration" id={id} aria-labelledby={headingId}>
      <h2 ref={heading} id={headingId} tabIndex={-1}>{returning ? "Submit Another Kolam" : "Register for the Competition"}</h2>
      <p className="preview-note" id={previewId}>{local
        ? "Local registration test. Use synthetic details only. Photos are optional previews and stay in this browser."
        : privateSubmission
          ? "Protected test integration. Use approved synthetic details and two JPEG or PNG photographs (up to 5 MB each)."
          : "Development preview · Details and photos stay in this browser. Submission is disabled."}</p>
      <form key={returning ? "repeat" : "new"} ref={form} aria-labelledby={headingId} autoComplete="off" onSubmit={submit}>
        {awaitingPhotoRetry ? (
          <div className="registration-reference" role="status">
            <dl ref={partialConfirmation} tabIndex={-1}>
              <dt>Participant ID (Registration Saved)</dt>
              <dd>{registeredParticipantId}</dd>
            </dl>
            <p className="registration-partial-note">
              Your participant registration is saved. Complete or retry your photograph upload below without registering again.
            </p>
          </div>
        ) : (
          <div className="form-grid">
            {fields.map((field) => <RegistrationField key={field} field={field} prefix={id} />)}
          </div>
        )}
        <div className="upload-list">
          <PhotoInput index={0} prefix={id} required={!local} strictPhotos={privateSubmission} onPhotoChanged={handlePhotoChanged} />
          <PhotoInput index={1} prefix={id} required={!local} strictPhotos={privateSubmission} onPhotoChanged={handlePhotoChanged} />
        </div>
        {!awaitingPhotoRetry && (
          <>
            <label className="terms">
              <input id={`${id}-accepted`} type="checkbox" required checked={draft.accepted}
                onChange={(event) => {
                  const accepted = event.currentTarget.checked;
                  setDraft((current) => ({ ...current, accepted }));
                }}
              />
              <span>I accept the {legalLinks.terms ? <a href={legalLinks.terms}>terms and conditions</a> : <a href="#rules">competition rules</a>}{local ? " and consent to saving these details in the local test database." : privateSubmission ? " and consent to saving these synthetic details and photographs for this protected test." : legalLinks.terms ? "." : " shown in this preview."}<RequiredMark /></span>
            </label>
            {submissionActive && <label className="terms">
              <input id={`${id}-eligible`} type="checkbox" required checked={eligible} onChange={(event) => setEligible(event.currentTarget.checked)} />
              <span>I confirm I meet the women-only eligibility requirement.<RequiredMark /></span>
            </label>}
          </>
        )}
        <div className="form-actions">
          <button type="button" className="button secondary" disabled={submitting} onClick={() => {
            if (form.current?.reportValidity()) setCheckedDraft(draft);
          }}>Check form</button>
          <button type="submit" className="button" disabled={!submissionActive || submitting} aria-describedby={previewId}>
            {submitLabel}
          </button>
        </div>
        <p className="form-status" role="status">{checkedDraft === draft
          ? submissionActive ? "The fields are ready to submit." : "The preview fields are ready. Registration is offline."
          : ""}</p>
        {submissionActive && error && <p className="form-status" role="alert">{error}</p>}
      </form>
      <button type="button" className="text-button returning" disabled={submitting || awaitingPhotoRetry} onClick={() => {
        toggleMode();
        setCheckedDraft(undefined);
        setError("");
        heading.current?.focus();
      }}>{returning ? "Back to first-time registration" : "Already Registered? Submit Another Kolam"}</button>
    </section>
  );
}
