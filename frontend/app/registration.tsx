"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { competition, legalLinks, photoGuidelines, registrationFields } from "./content";
import { useRegistrationDraft, type FieldName, type PhotoSelection } from "./registration-draft";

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

function PhotoInput({ index, prefix, required }: { index: 0 | 1; prefix: string; required: boolean }) {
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
    setDraft((current) => {
      if (failedUrl && current.photos[index]?.url !== failedUrl) return current;
      const photos: typeof current.photos = [...current.photos];
      photos[index] = next;
      return { ...current, photos };
    });
  }

  return (
    <div className="upload">
      <label htmlFor={id}>Photograph {index + 1} · {guide.title}{required && <RequiredMark />}</label>
      <span className="sr-only" id={`${id}-hint`}>{guide.summary}</span>
      <div className="file-picker">
        <span className="file-button" aria-hidden="true">{selection?.file ? "Replace" : "Choose file"}</span>
        <span className="file-name" aria-hidden="true">{selection?.file?.name ?? "No file chosen"}</span>
        <input
          ref={input} id={id} type="file" accept="image/*" required={required}
          aria-describedby={`${id}-hint${selection?.error ? ` ${id}-error` : ""}`} aria-invalid={selection?.error ? true : undefined}
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            if (!file) return;
            updateSelection(file.type.startsWith("image/")
              ? { file, url: URL.createObjectURL(file) }
              : { error: "Choose an image file." });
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

export function Registration({ id }: { id: "registration" }) {
  const { returning, toggleMode, draft, setDraft } = useRegistrationDraft();
  const [checkedDraft, setCheckedDraft] = useState<typeof draft>();
  const [eligible, setEligible] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [publicId, setPublicId] = useState<string>();
  const [error, setError] = useState("");
  const submissionLock = useRef<"idle" | "saving" | "saved">("idle");
  const form = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const confirmation = useRef<HTMLElement>(null);
  const confirmationHeading = useRef<HTMLHeadingElement>(null);
  const fields = returning ? (["whatsapp"] as const) : Object.keys(registrationFields) as FieldName[];
  const headingId = `${id}-heading`;
  const previewId = `${id}-preview`;
  const local = Boolean(registrationUrl && !returning);

  useEffect(() => {
    if (!local || !publicId) return;
    confirmationHeading.current?.focus({ preventScroll: true });
    confirmation.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [local, publicId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!registrationUrl || returning || submissionLock.current !== "idle") return;
    setCheckedDraft(undefined);
    setError("");
    const { values, accepted } = draft;
    const phone = values.whatsapp?.trim().replace(/[\s()-]/g, "") ?? "";
    if (!/^(?:\d{10}|\+[1-9]\d{7,14})$/.test(phone)) {
      setError("Enter a 10-digit Indian number or an international number with its + country code.");
      document.getElementById(`${id}-whatsapp`)?.focus();
      return;
    }

    submissionLock.current = "saving";
    setSubmitting(true);
    try {
      const response = await fetch(registrationUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...values, age: Number(values.age), accepted, eligible }),
        signal: AbortSignal.timeout(8000),
      });
      const result = await response.json();
      if (response.status === 201 && typeof result.publicId === "string" && /^RIO-[0-9a-f-]{36}$/.test(result.publicId)) {
        submissionLock.current = "saved";
        setPublicId(result.publicId);
        setDraft({ values: {}, photos: [], accepted: false });
        setEligible(false);
      } else if (response.status === 422 && result.fields && typeof result.fields === "object") {
        const firstField = [...fields, "accepted", "eligible"].find((field) => typeof result.fields[field] === "string");
        setError(firstField ? result.fields[firstField] : "Check your registration details.");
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
    }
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

  return (
    <section className="registration" id={id} aria-labelledby={headingId}>
      <h2 ref={heading} id={headingId} tabIndex={-1}>{returning ? "Submit Another Kolam" : "Register for the Competition"}</h2>
      <p className="preview-note" id={previewId}>{local
        ? "Local registration test. Use synthetic details only. Photos are optional previews and stay in this browser."
        : "Development preview · Details and photos stay in this browser. Submission is disabled."}</p>
      <form key={returning ? "repeat" : "new"} ref={form} aria-labelledby={headingId} autoComplete="off" onSubmit={submit}>
        <div className="form-grid">
          {fields.map((field) => <RegistrationField key={field} field={field} prefix={id} />)}
        </div>
        <div className="upload-list">
          <PhotoInput index={0} prefix={id} required={!local} />
          <PhotoInput index={1} prefix={id} required={!local} />
        </div>
        <label className="terms">
          <input id={`${id}-accepted`} type="checkbox" required checked={draft.accepted}
            onChange={(event) => {
              const accepted = event.currentTarget.checked;
              setDraft((current) => ({ ...current, accepted }));
            }}
          />
          <span>I accept the {legalLinks.terms ? <a href={legalLinks.terms}>terms and conditions</a> : <a href="#rules">competition rules</a>}{local ? " and consent to saving these details in the local test database." : legalLinks.terms ? "." : " shown in this preview."}<RequiredMark /></span>
        </label>
        {local && <label className="terms">
          <input id={`${id}-eligible`} type="checkbox" required checked={eligible} onChange={(event) => setEligible(event.currentTarget.checked)} />
          <span>I confirm I meet the women-only eligibility requirement.<RequiredMark /></span>
        </label>}
        <div className="form-actions">
          <button type="button" className="button secondary" disabled={submitting} onClick={() => {
            if (form.current?.reportValidity()) setCheckedDraft(draft);
          }}>Check form</button>
          <button type="submit" className="button" disabled={!local || submitting} aria-describedby={previewId}>
            {local ? submitting ? "Registering…" : "Register participant" : "Submit Entry"}
          </button>
        </div>
        <p className="form-status" role="status">{checkedDraft === draft
          ? local ? "The fields are ready to submit." : "The preview fields are ready. Registration is offline."
          : ""}</p>
        {local && error && <p className="form-status" role="alert">{error}</p>}
      </form>
      <button type="button" className="text-button returning" disabled={submitting} onClick={() => {
        toggleMode();
        setCheckedDraft(undefined);
        setError("");
        heading.current?.focus();
      }}>{returning ? "Back to first-time registration" : "Already Registered? Submit Another Kolam"}</button>
    </section>
  );
}
