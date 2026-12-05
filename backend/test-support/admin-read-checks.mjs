import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes, randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import { createAdminAccount } from "../src/admin-auth.ts";
import { adminReadOnlyOptions, createAdminApp } from "../src/admin-server.ts";
import { adminImageKey } from "../src/admin-images.ts";
import { PrismaClient } from "../src/generated/prisma/client.ts";

export async function exerciseAdminReads(t, owner, target, firstParticipant) {
  const role = "rio_admin_reader";
  await owner.query(`
    CREATE ROLE ${role} LOGIN PASSWORD '${target.password}';
    ALTER ROLE ${role} SET timezone = 'Asia/Kolkata';
    GRANT USAGE ON SCHEMA public TO ${role};
    GRANT SELECT (id, public_id, name, relation_name, age, whatsapp, email, locality, address, created_at, consent_at)
      ON public.participants TO ${role};
    GRANT SELECT (id, number, opens_at, closes_at, status) ON public.rounds TO ${role};
    GRANT SELECT (id, public_id, participant_id, round_id, slot, submitted_at, status) ON public.submissions TO ${role};
    GRANT SELECT (id, submission_id, kind, object_key, content_type) ON public.submission_images TO ${role};
  `);
  await owner.query("UPDATE public.rounds SET opens_at = now() - interval '1 minute', closes_at = now() + interval '1 hour' WHERE number = 2");
  const reserved = "RIO-DEMO-" + randomUUID();
  await owner.query(`INSERT INTO public.submissions
    (id, public_id, participant_id, round_id, slot, status, reservation_expires_at, updated_at)
    SELECT $1, $2, p.id, r.id, 2, 'RESERVED', NOW() - INTERVAL '1 minute', NOW()
    FROM public.participants p CROSS JOIN public.rounds r WHERE p.public_id=$3 AND r.number=2`,
  [randomUUID(), reserved, firstParticipant]);
  const database = { ...target, user: role, options: adminReadOnlyOptions };
  const db = new PrismaClient({ adapter: new PrismaPg(database) });
  const reader = new pg.Client(database);
  await reader.connect();
  assert.equal((await reader.query("SELECT current_setting('TimeZone') AS zone")).rows[0].zone, "UTC");
  const password = randomBytes(24).toString("hex");
  const account = await createAdminAccount("admin@example.invalid", password);
  const origin = "http://127.0.0.1:3001";
  const signed = [];
  const app = createAdminApp({ db, account, origin, signImage: async (image, roundId, submissionId) => {
    signed.push(adminImageKey(image, roundId, submissionId));
    return "https://fixture.example.invalid/" + image.kind;
  } });
  const server = app.listen(0, "127.0.0.1");
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await db.$disconnect();
    await reader.end();
  });
  await once(server, "listening");
  const url = `http://127.0.0.1:${server.address().port}/api/admin`;
  const login = await fetch(url + "/auth/login", {
    method: "POST", headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ email: account.email, password }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const request = (path) => fetch(url + path, { redirect: "manual", headers: { cookie } });
  async function get(path) {
    const response = await request(path);
    assert.equal(response.status, 200, path + " returned " + response.status);
    return response.json();
  }
  const dashboard = await get("/dashboard");
  assert.equal(dashboard.participants, 2);
  assert.equal(dashboard.submissions, 5);
  assert.deepEqual(dashboard.rounds.map((round) => round._count.submissions), [4, 1]);
  assert.equal(dashboard.currentRound, 2);
  assert.ok(dashboard.recent.every((entry) => entry.publicId !== reserved));
  const people = await get("/participants?q=" + encodeURIComponent("+1 (202) 555-0100") + "&page=1&limit=1");
  assert.equal(people.total, 1);
  assert.equal(people.rows[0].publicId, firstParticipant);
  assert.equal(people.rows[0]._count.submissions, 3);
  const person = await get("/participants/" + firstParticipant + "?page=2&limit=2");
  assert.equal(person.submissions.length, 1);
  assert.equal(person.relationName, "RIO Synthetic Relation");
  assert.deepEqual(person.weeks, [{ week: 1, completed: 2, remaining: null }, { week: 2, completed: 1, remaining: 1 }]);
  assert.equal((await request("/participants?limit=31")).status, 400);
  assert.equal((await request("/submissions?round=1&round=2")).status, 400);
  const gallery = await get("/submissions?round=1&limit=1&q=" + firstParticipant);
  assert.equal(gallery.total, 2);
  const id = gallery.rows[0].publicId;
  const entry = await get("/submissions/" + id);
  assert.equal(entry.participant.publicId, firstParticipant);
  assert.deepEqual(entry.images.map(({ kind }) => kind).sort(), ["MAIN", "VERIFICATION"]);
  assert.equal((await request("/submissions/" + reserved)).status, 404);
  assert.equal((await request("/submissions/" + reserved + "/images/MAIN")).status, 404);
  for (const kind of ["MAIN", "VERIFICATION"]) {
    const image = await request("/submissions/" + id + "/images/" + kind);
    assert.equal(image.status, 302);
    assert.equal(image.headers.get("location"), "https://fixture.example.invalid/" + kind);
    assert.match(image.headers.get("cache-control"), /no-store/);
  }
  assert.equal(new Set(signed).size, 2);
  for (const sql of [
    "UPDATE public.participants SET age=20 WHERE false", "DELETE FROM public.submissions WHERE false",
    "SELECT updated_at FROM public.participants", "SELECT count(*) FROM public.submission_images WHERE false FOR UPDATE",
  ]) await assert.rejects(reader.query(sql));
}
