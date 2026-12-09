"use client";

import { DataState, useAdminData } from "../../../components/live";
import { PageHeading } from "../../../components/ui";
import { competition } from "../../../lib/data";

export default function Settings() {
  const profile = useAdminData<{ email: string; role: "ADMIN" }>("/auth/me");
  return <>
    <PageHeading title="Settings">View the signed-in account and competition information.</PageHeading>
    <div className="settings-grid">
      {!profile.data ? <DataState error={profile.error} retry={profile.refresh} /> : <section className="panel inset"><h2>Admin profile</h2>
        <dl className="detail-grid compact"><div><dt>Email</dt><dd>{profile.data.email}</dd></div><div><dt>Role</dt><dd>Admin</dd></div></dl>
      </section>}
      <section className="panel inset"><h2>Competition information</h2>
        <dl className="detail-grid compact"><div><dt>Competition</dt><dd>{competition}</dd></div>
          <div><dt>Organiser</dt><dd>RIO Children’s Hospital</dd></div></dl>
      </section>
    </div>
  </>;
}
