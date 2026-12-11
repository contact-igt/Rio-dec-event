"use client";

import Image from "next/image";
import { useEffect, useState, type FormEvent } from "react";
import { AdminError, adminRequest } from "../../../lib/api";
import { DataState, useAdminData } from "../../../components/live";

type Sponsor = { id:string;name:string;website:string|null;position:number;visible:boolean;hasLogo:boolean };

export function SponsorsPanel({ id,name,onClose }: { id:string;name:string;onClose():void }) {
  const path = "/competitions/"+id+"/sponsors";
  const { data,error,refresh } = useAdminData<{ rows:Sponsor[] }>(path);
  const [selected,setSelected] = useState<Sponsor | "new">();
  const [removing,setRemoving] = useState<Sponsor>();
  const [file,setFile] = useState<File>();
  const [preview,setPreview] = useState<string>();
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  const [failure,setFailure] = useState("");
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); },[preview]);
  function edit(value?: Sponsor | "new") {
    setSelected(value);setPreview(undefined);setFile(undefined);setFailure("");setMessage("");
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);setFailure("");
    try {
      let logo: string | undefined;
      if (file) {
        if (file.size>2097152) throw new Error("logo-size");
        const bytes = new Uint8Array(await file.arrayBuffer());
        logo = btoa(Array.from(bytes,(byte) => String.fromCharCode(byte)).join(""));
      }
      await adminRequest(path,{ method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({
        action:removing ? "remove" : "save",id:removing?.id ?? (typeof selected==="object" ? selected.id : undefined),
        name:form.get("name"),website:form.get("website"),position:Number(form.get("position")),visible:form.has("visible"),logo,
      }) });
      edit();setRemoving(undefined);refresh();setMessage(removing ? "Sponsor removed." : "Sponsor saved.");
    } catch (error) {
      const code = error instanceof AdminError ? error.code : undefined;
      setFailure(code==="INVALID_SPONSOR_LOGO" || error instanceof Error && error.message==="logo-size" ?
        "Choose a valid PNG, JPEG, JFIF or WebP logo up to 2 MB." : code==="INVALID_SPONSOR_LINK" ?
          "Enter the sponsor’s complete HTTPS website address." : error instanceof AdminError && error.status===413 ?
          "The upload exceeds the server size limit." : code==="SPONSOR_STORAGE_UNAVAILABLE" ?
          "Logo storage is temporarily unavailable. Try again." : "Could not save the sponsor. Check the details and try again.");
    } finally { setBusy(false); }
  }
  const previous = typeof selected==="object" ? selected : undefined;
  return <section className="panel inset">
    <div className="section-header"><h2>{name} sponsors</h2><button type="button" className="button button--secondary" onClick={onClose}>Back to competition</button></div>
    {message && <p role="status">{message}</p>}
    {failure && <p role="alert" className="field-error">{failure}</p>}
    {removing ? <form className="form-stack" onSubmit={save}><p>Remove {removing.name} from this competition?</p>
      <div className="form-actions"><button type="submit" className="button button--primary" disabled={busy}>Remove sponsor</button>
        <button type="button" className="button button--secondary" disabled={busy} onClick={() => setRemoving(undefined)}>Cancel</button></div></form> :
    selected ? <form className="form-stack" onSubmit={save}>
      <label>Sponsor name<input name="name" defaultValue={previous?.name} maxLength={100} required /></label>
      <label>Website (optional)<input name="website" type="url" defaultValue={previous?.website ?? ""} /></label>
      <label>Display order<input name="position" type="number" min={1} max={1000} defaultValue={previous?.position ??
        Math.min(1000,(data?.rows.at(-1)?.position ?? 0)+1)} required /></label>
      <label>Logo (PNG, JPEG, JFIF or WebP, up to 2 MB)
        <input type="file" accept="image/png,image/jpeg,image/webp,.jfif" onChange={(event) => {
          const next = event.currentTarget.files?.[0];
          if (next && next.size>2097152) {
            event.currentTarget.value="";setPreview(undefined);setFile(undefined);setFailure("Choose a logo up to 2 MB.");return;
          }
          setFailure("");
          setPreview(next ? URL.createObjectURL(next) : undefined);setFile(next);
        }} />
      </label>
      {(preview || previous?.hasLogo) && <Image unoptimized
        src={preview ?? "/api/admin"+path+"/"+previous?.id+"/logo"} width={96} height={72} alt="Sponsor logo preview"
        style={{ objectFit:"contain" }} />}
      <label className="check-row"><input type="checkbox" name="visible" defaultChecked={previous?.visible ?? false} />Show on the landing page</label>
      <div className="form-actions"><button type="submit" className="button button--primary" disabled={busy}>Save sponsor</button>
        <button type="button" className="button button--secondary" onClick={() => edit()} disabled={busy}>Cancel</button></div>
    </form> : <>
      <button type="button" className="button button--primary" onClick={() => edit("new")}>Add sponsor</button>
      {!data ? <DataState error={error} retry={refresh} /> : data.rows.length===0 ? <p>No sponsors configured.</p> :
        <ul className="detail-list">{data.rows.map((sponsor) => <li key={sponsor.id}>
          {sponsor.hasLogo && <Image unoptimized src={"/api/admin"+path+"/"+sponsor.id+"/logo"} width={64} height={48}
            alt="" style={{ objectFit:"contain" }} />}
          <strong>{sponsor.name}</strong> · {sponsor.visible ? "Visible" : "Hidden"} · Display order {sponsor.position}
          {sponsor.website && <p>{sponsor.website}</p>}
          <div className="form-actions"><button type="button" className="button button--secondary" onClick={() => edit(sponsor)}>Edit</button>
            <button type="button" className="button button--secondary" onClick={() => { setFailure("");setRemoving(sponsor); }}>Remove</button></div>
        </li>)}</ul>}
    </>}
  </section>;
}
