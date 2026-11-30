"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { competition, legalLinks, photoGuidelines, registrationFields } from "./content";
import { useRegistrationDraft, type FieldName, type PhotoSelection } from "./registration-draft";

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

function PhotoInput({ index, prefix }: { index: 0 | 1; prefix: string }) {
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
    // Mirror the shared draft so native required validation works at either form.
    field.files = transfer.files;
    field.setCustomValidity(selection?.error ?? "");
  }, [selection]);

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
      <label htmlFor={id}>Photograph {index + 1} · {guide.title}<RequiredMark /></label>
      <span className="sr-only" id={`${id}-hint`}>{guide.summary}</span>
      <div className="file-picker">
        <span className="file-button" aria-hidden="true">{selection?.file ? "Replace" : "Choose file"}</span>
        <span className="file-name" aria-hidden="true">{selection?.file?.name ?? "No file chosen"}</span>
        <input
          ref={input} id={id} type="file" accept="image/*" required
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

export function Registration({ id }: { id: "registration" | "final-registration" }) {
  const { returning, toggleMode, draft, setDraft } = useRegistrationDraft();
  const [checkedDraft, setCheckedDraft] = useState<typeof draft>();
  const form = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const fields = returning ? (["whatsapp"] as const) : Object.keys(registrationFields) as FieldName[];
  const headingId = `${id}-heading`;
  const previewId = `${id}-preview`;

  return (
    <section className="registration" id={id} aria-labelledby={headingId}>
      <h2 ref={heading} id={headingId} tabIndex={-1}>{returning ? "Submit Another Kolam" : "Register for the Competition"}</h2>
      <p className="preview-note" id={previewId}>Development preview · Details and photos stay in this browser. Submission is disabled.</p>
      <form key={returning ? "repeat" : "new"} ref={form} aria-labelledby={headingId} autoComplete="off" onSubmit={(event) => event.preventDefault()}>
        <div className="form-grid">
          {fields.map((field) => <RegistrationField key={field} field={field} prefix={id} />)}
        </div>
        <div className="upload-list">
          <PhotoInput index={0} prefix={id} />
          <PhotoInput index={1} prefix={id} />
        </div>
        <label className="terms">
          <input type="checkbox" required checked={draft.accepted}
            onChange={(event) => {
              const accepted = event.currentTarget.checked;
              setDraft((current) => ({ ...current, accepted }));
            }}
          />
          <span>I accept the {legalLinks.terms ? <a href={legalLinks.terms}>terms and conditions</a> : <a href="#rules">competition rules</a>}{legalLinks.terms ? "." : " shown in this preview."}<RequiredMark /></span>
        </label>
        <div className="form-actions">
          <button type="button" className="button secondary" onClick={() => {
            if (form.current?.reportValidity()) setCheckedDraft(draft);
          }}>Check form</button>
          <button type="submit" className="button" disabled aria-describedby={previewId}>Submit Entry</button>
        </div>
        <p className="form-status" role="status">{checkedDraft === draft ? "The preview fields are ready. Registration is offline." : ""}</p>
      </form>
      <button type="button" className="text-button returning" onClick={() => {
        toggleMode();
        setCheckedDraft(undefined);
        heading.current?.focus();
      }}>{returning ? "Back to first-time registration" : "Already Registered? Submit Another Kolam"}</button>
    </section>
  );
}
