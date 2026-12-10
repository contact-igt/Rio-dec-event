"use client";

import { ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import Image from "next/image";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { imageCredits } from "../lib/data";

export function Brand({ size = "normal" }: { size?: "normal" | "large" }) {
  return <Image className={`brand-img brand-img--${size}`} src="/images/rio-hospital-logo.png" alt="RIO Hospital for Women and Children" width={195} height={113} priority={size === "large"} />;
}

export function PageHeading({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="page-heading">
    <div><h1>{title}</h1>{children && <p>{children}</p>}</div>
    {action}
  </div>;
}

export function Status({ value }: { value: string }) {
  const tone = ["Reviewed", "Confirmed", "Open", "Granted", "Submitted"].includes(value) ? "green"
    : ["Pending", "Draft"].includes(value) ? "amber" : "neutral";
  return <span className={`status status--${tone}`}>{value}</span>;
}

export function SearchField({ value, onChange, placeholder }: { value: string; onChange(value: string): void; placeholder: string }) {
  return <label className="search-field"><Search size={17} aria-hidden /><span className="sr-only">{placeholder}</span>
    <input type="search" value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} />
  </label>;
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="empty"><h2>{title}</h2>{children && <p>{children}</p>}</div>;
}

export function Pagination({ total, page, pageSize, onChange }: { total: number; page: number; pageSize: number; onChange(page: number): void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return <div className="pagination">
    <span>{total ? `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} of ${total}` : "0 results"}</span>
    <div>
      <button type="button" className="icon-button" aria-label="Previous page" disabled={page <= 1} onClick={() => onChange(page - 1)}><ChevronLeft size={17} /></button>
      <span>Page {page} of {pages}</span>
      <button type="button" className="icon-button" aria-label="Next page" disabled={page >= pages} onClick={() => onChange(page + 1)}><ChevronRight size={17} /></button>
    </div>
  </div>;
}

export function Modal({ title, children, onClose, className = "" }: { title: string; children: ReactNode; onClose(): void; className?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const current = dialog.current;
    current?.showModal();
    return () => current?.close();
  }, []);
  return <dialog ref={dialog} className={`modal ${className}`} aria-labelledby={titleId}
    onCancel={(event) => { event.preventDefault(); onClose(); }}
    onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="modal-content"><div className="modal-heading">
      <h2 id={titleId}>{title}</h2><button type="button" className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={20} /></button>
    </div>{children}</div>
  </dialog>;
}

export function PhotoCredits() {
  return <details className="credits"><summary>Sample photography credits</summary>
    <ul>{imageCredits.map((photo) => <li key={photo.src}>
      <a href={photo.source}>{photo.title}</a> by {photo.author}, <a href={photo.licenseUrl}>{photo.license}</a>.
    </li>)}</ul>
    <p>Images were converted to WebP and may be cropped in previews. Photo pairs are illustrative.</p>
  </details>;
}
