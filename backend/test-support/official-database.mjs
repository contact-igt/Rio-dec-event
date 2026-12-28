import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import { createAdminAccount } from "../src/admin-auth.ts";
import { PrismaClient } from "../src/generated/prisma/client.ts";

const day = 86_400_000;

// A disposable database with every migration and the same official grant scripts used in production.
export async function officialDatabase(t, pgBin) {
  const directory = await mkdtemp(join(tmpdir(), "rio-official-"));
  const data = join(directory, "data");
  const password = randomBytes(24).toString("hex");
  const run = (command, args) => execFileSync(join(pgBin, command), args, { stdio: "ignore", timeout: 25_000 });
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address();
  await new Promise((resolve) => probe.close(resolve));
  const target = { host: "127.0.0.1", port, password, database: "rio_kolam" };
  const clients = [];
  let owner;
  let started = false;
  t.after(async () => {
    await Promise.allSettled(clients.map((client) => client.$disconnect()));
    await owner?.end();
    if (started) run("pg_ctl", ["-D", data, "-m", "fast", "-w", "stop"]);
    await rm(directory, { force: true, recursive: true });
  });
  await writeFile(join(directory, "password"), password, { mode: 0o600 });
  run("initdb", ["-D", data, "-U", "rio_test_owner", "-A", "scram-sha-256", "--pwfile", join(directory, "password"), "--no-locale"]);
  run("pg_ctl", ["-D", data, "-l", join(directory, "server.log"), "-o", `-h 127.0.0.1 -p ${port} -k ${directory}`, "-w", "start"]);
  started = true;
  const setup = new pg.Client({ ...target, user: "rio_test_owner", database: "postgres" });
  await setup.connect();
  await setup.query("CREATE DATABASE rio_kolam");
  await setup.end();
  owner = new pg.Client({ ...target, user: "rio_test_owner" });
  await owner.connect();
  const migrations = new URL("../prisma/migrations/", import.meta.url);
  const names = (await readdir(migrations, { withFileTypes: true })).filter((entry) => entry.isDirectory()).map(({ name }) => name).sort();
  for (const name of names) await owner.query(await readFile(new URL(`${name}/migration.sql`, migrations), "utf8"));
  for (const role of ["rio_official_admin_reader", "rio_official_judging_writer", "rio_official_photo_writer"]) {
    await owner.query(`CREATE ROLE ${role} LOGIN PASSWORD '${password}'`);
  }
  for (const name of ["official-competition", "judge-assignment-history", "revised-competition", "official-instagram"]) {
    await owner.query(await readFile(new URL(`../deploy/${name}-grants.sql`, import.meta.url), "utf8"));
  }
  return { owner, target, connect(user, options = {}) {
    const client = new PrismaClient({ adapter: new PrismaPg({ ...target, user, options: "-c search_path=public -c timezone=UTC", ...options }) });
    clients.push(client);
    return client;
  } };
}

// Fictional competition whose first week has closed and passed its publication time.
export async function closedWeek(owner, { status = "ACTIVE", limit = 2 } = {}) {
  const competitionId = randomUUID();
  const roundId = randomUUID();
  const at = (days) => new Date(Date.now() + days * day);
  await owner.query(`INSERT INTO competitions(id,name,status,starts_at,ends_at,final_opens_at,final_closes_at,results_at,winner_count,
      revised_workflow,final_entry_policy,final_shortlist_limit,final_review_opens_at,final_shortlist_select_at,final_shortlist_at)
    VALUES($1,'Synthetic competition',$2,$3,$4,$5,$6,$7,1,true,'DAILY',2,$5,$6,$6)`,
  [competitionId, status, at(-10), at(30), at(5), at(10), at(12)]);
  await owner.query(`INSERT INTO competition_round_settings(competition_id,number,opens_at,closes_at,publish_after,shortlist_limit)
    VALUES($1,1,$2,$3,$3,$4)`, [competitionId, at(-9), at(-1), limit]);
  await owner.query(`INSERT INTO rounds(id,competition_id,number,opens_at,closes_at,status,updated_at)
    VALUES($1,$2,1,$3,$4,'CLOSED',now())`, [roundId, competitionId, at(-9), at(-1)]);
  await owner.query("INSERT INTO competition_workflow_rounds(round_id,shortlist_limit,publish_after) VALUES($1,$2,$3)", [roundId, limit, at(-1)]);
  return { competitionId, roundId };
}

export async function submittedEntry(owner, { competitionId, roundId }, publicId, whatsapp) {
  const participantId = randomUUID();
  const submissionId = randomUUID();
  await owner.query(`INSERT INTO participants(id,competition_id,public_id,whatsapp,name,relation_name,age,locality,address,consent_at,updated_at)
    VALUES($1,$2,$3,$4,'Synthetic Participant','',30,'Test locality','Test address',now(),now())`, [participantId, competitionId, publicId, whatsapp]);
  await owner.query(`INSERT INTO submissions(id,competition_id,public_id,participant_id,round_id,slot,status,submitted_at,updated_at)
    VALUES($1,$2,$3,$4,$5,1,'SUBMITTED',now()-interval '2 days',now())`, [submissionId, competitionId, `RIO-${randomUUID()}`, participantId, roundId]);
  return { participantId, submissionId, publicId, whatsapp, reference: `${publicId}-W1-01` };
}

// One active judge assigned to the week, with a random password used only by this disposable database.
export async function assignedJudge(owner, { roundId }, email = "judge@example.invalid") {
  const password = randomBytes(24).toString("hex");
  const account = await createAdminAccount(email, password);
  const id = randomUUID();
  await owner.query(`INSERT INTO judges(id,name,email,salt,password_hash,active,updated_at) VALUES($1,'Synthetic judge',$2,$3,$4,true,now())`,
    [id, email, account.salt.toString("hex"), account.hash.toString("hex")]);
  await owner.query("INSERT INTO judging_weeks(round_id) VALUES($1)", [roundId]);
  await owner.query("INSERT INTO judging_assignments(round_id,judge_id) VALUES($1,$2)", [roundId, id]);
  return { id, email, password };
}
