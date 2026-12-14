"use client";

import { roundLabel } from "../lib/api";
import { ImageOff, Maximize2 } from "lucide-react";
import Image from "next/image";
import { useEffect, useState } from "react";
import { AdminError, adminAsset,adminRequest, type ImageKind, type Round } from "../lib/api";
import { EmptyState, Modal } from "./ui";

export function useAdminData<T>(path: string | null) {
  const [revision, setRevision] = useState(0);
  const key = path + "#" + revision;
  const [result, setResult] = useState<{ key: string; data?: T; error?: number }>();
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      adminRequest<T>(path, { signal: controller.signal }).then((data) => {
        if (!controller.signal.aborted) setResult({ key, data });
      }).catch((error: unknown) => {
        if (controller.signal.aborted) return;
        const status = error instanceof AdminError ? error.status : 503;
        if (status === 401) { window.location.replace("/login"); return; }
        setResult({ key, error: status });
      });
    }, path.includes("q=") ? 220 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [key, path]);
  const current = result?.key === key ? result : undefined;
  return { data: current?.data, error: current?.error, loading: !current, refresh: () => setRevision((previous) => previous + 1) };
}

export function DataState({ error, retry }: { error?: number; retry(): void }) {
  if (!error) return <p className="panel inset muted" role="status">Loading competition data…</p>;
  return <div className="panel">
    <EmptyState title={error === 404 ? "Record not found" : "Could not load competition data"}>
      Try again in a moment.
    </EmptyState>
    <div className="inset"><button type="button" className="button button--secondary" onClick={retry}>Try again</button></div>
  </div>;
}

export function RoundTabs({ rounds, value, onChange, includeAll = false }: {
  rounds: Round[]; value: number | undefined; onChange(value: number | undefined): void; includeAll?: boolean;
}) {
  return <div className="round-tabs" aria-label="Filter by round" role="group">
    {includeAll && <button type="button" className="button button--secondary" aria-pressed={!value} onClick={() => onChange(undefined)}>All weeks</button>}
    {rounds.map((round) => <button key={round.number} type="button" className="button button--secondary"
      aria-pressed={round.number === value} onClick={() => onChange(round.number)}>{roundLabel(round)}</button>)}
  </div>;
}

export function PrivatePhoto({ id, kind, available = true, enlarge = false, root = "" }: {
  id: string; kind: ImageKind; available?: boolean; enlarge?: boolean; root?:string;
}) {
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [loadedSource, setLoadedSource] = useState("");
  const label = kind === "MAIN" ? "Kolam Photo" : "Person with Kolam";
  const original = adminAsset(`${root}/submissions/${encodeURIComponent(id)}/images/${kind}?attempt=${attempt}`);
  const src = original + "&variant=preview";
  function retry() { setFailed(false); setAttempt((value) => value + 1); }
  function onError() {
    if (attempt === 0) retry();
    else setFailed(true);
  }
  if (!available || failed) return <div className="photo-unavailable"><ImageOff size={21} aria-hidden />
    <span>{label} unavailable</span>{available && <button type="button" className="text-button" onClick={retry}>Retry photo</button>}</div>;
  const image = <Image key={src} src={src} alt={label} fill unoptimized referrerPolicy="no-referrer"
    onLoad={() => setLoadedSource(src)} onError={onError} />;
  const loading = loadedSource !== src && <span className="photo-loading" role="status">Loading {label.toLowerCase()}…</span>;
  return <>
    {enlarge
      ? <button type="button" className="photo-button" onClick={() => setOpen(true)} aria-label={`Enlarge ${label}`}>
        {image}{loading}
        <span><Maximize2 size={17} aria-hidden /></span></button>
      : <div className="entry-photo">{image}{loading}</div>}
    {open && <Modal title={label} onClose={() => setOpen(false)} className="image-modal">
      <Image src={original} className="image-full" alt={label} width={1200} height={900} unoptimized referrerPolicy="no-referrer"
        loading="eager" onError={() => { setOpen(false); if (attempt < 2) retry(); else setFailed(true); }} />
    </Modal>}
  </>;
}
