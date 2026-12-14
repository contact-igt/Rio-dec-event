import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFile, readdir } from "node:fs/promises";
import express from "express";
import pg from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.ts";
import { clientWorkflowRoutes, publicClientResults } from "../src/client-workflow.ts";
import { competitionDraftRoutes } from "../src/competition-drafts.ts";
import { demoAccessDeadline } from "../src/demo-schedule.ts";
import { participantResults } from "../src/participant-results.ts";
import { createPrivateRegistrationApp, privateCompetitionRound } from "../src/private-registration-server.ts";
import { privatePhotoRoutes } from "../src/private-photo-routes.ts";
import { createPrivatePhotoSubmissions } from "../src/private-photo-submissions.ts";

export async function exerciseClientWorkflow(t, bootstrap, target) {
  const database = "rio_kolam_client_demo";
  await bootstrap.query(`CREATE DATABASE ${database}`);
  const owner = new pg.Client({ ...target, database, user: "rio_test_owner" });
  await owner.connect();
  t.after(() => owner.end());
  const migrations = new URL("../prisma/migrations/", import.meta.url);
  for (const { name } of (await readdir(migrations, { withFileTypes: true })).filter((entry) => entry.isDirectory()).sort((a,b) => a.name.localeCompare(b.name))) {
    await owner.query(await readFile(new URL(name + "/migration.sql", migrations), "utf8"));
  }
  await owner.query(`CREATE ROLE rio_admin_live_reader; CREATE ROLE rio_demo_photo_writer LOGIN PASSWORD '${target.password}';
    GRANT SELECT (id, public_id) ON participants TO rio_admin_live_reader;
    GRANT SELECT (id,public_id,whatsapp,legacy_public_id,address) ON participants TO rio_demo_photo_writer;
    GRANT INSERT (id, name,relation_name,age,whatsapp,email,locality,address,consent_at,created_at,updated_at)
      ON participants TO rio_demo_photo_writer;
    GRANT SELECT (id,number,opens_at,closes_at,status) ON rounds TO rio_demo_photo_writer;
    GRANT SELECT (id,public_id,participant_id,round_id,slot,status) ON submissions TO rio_demo_photo_writer;
    GRANT SELECT (name,relation_name,age,email,locality) ON participants TO rio_demo_photo_writer;
    GRANT USAGE ON SEQUENCE participant_registration_id_seq TO rio_demo_photo_writer`);
  for (const name of ["judging-grants.sql", "demo-review-grants.sql", "client-workflow-grants.sql", "weekly-score-shortlist-grants.sql", "competition-draft-grants.sql"]) {
    const sql = await readFile(new URL("../deploy/" + name, import.meta.url), "utf8");
    await owner.query(sql.replace("CONNECT ON DATABASE rio_kolam TO", "CONNECT ON DATABASE rio_kolam_client_demo TO"));
  }
  const revisedGrants = await readFile(new URL("../deploy/revised-competition-grants.sql", import.meta.url), "utf8");
  await owner.query(revisedGrants.replaceAll("rio_official_admin_reader", "rio_admin_live_reader")
    .replaceAll("rio_official_photo_writer", "rio_demo_photo_writer")
    .replaceAll("rio_official_judging_writer", "rio_judging_writer"));
  const writer = new PrismaClient({ adapter: new PrismaPg({ ...target, database, user: "rio_judging_writer" }) });
  const reader = new PrismaClient({ adapter: new PrismaPg({ ...target, database, user: "rio_test_owner" }) });
  const photoWriter = new PrismaClient({ adapter: new PrismaPg({ ...target, database, user: "rio_demo_photo_writer" }) });
  t.after(() => Promise.all([writer.$disconnect(), reader.$disconnect(), photoWriter.$disconnect()]));
  const judgeId = randomUUID();
  await owner.query(`INSERT INTO judges (id,name,email,salt,password_hash,active,updated_at)
    VALUES ($1,'Synthetic Judge','judge-test@example.invalid',$2,$3,true,now())`, [judgeId, "0".repeat(32), "0".repeat(128)]);
  const roundIds = [];
  for (const week of [1, 2, 3]) {
    const id = randomUUID();
    roundIds.push(id);
    await owner.query(`INSERT INTO rounds (id,number,opens_at,closes_at,status,updated_at)
      VALUES($1,$2,'2030-01-01','2030-01-02','PLANNED',now())`, [id, week]);
    await owner.query("INSERT INTO judging_weeks(round_id) VALUES($1)", [id]);
    await owner.query("INSERT INTO judging_assignments(round_id,judge_id) VALUES($1,$2)", [id, judgeId]);
  }
  for (const [person, week, slot] of [[1,1,1],[1,1,2],[2,1,1],[1,2,1],[2,2,1],[3,3,1]]) {
    const id = randomUUID();
    const participantId = "RIO00" + person;
    await owner.query(`INSERT INTO participants(id,public_id,whatsapp,name,relation_name,age,locality,address,consent_at,updated_at)
      VALUES($1,$2,$3,'Synthetic Participant','Synthetic Contact',30,'Fixture','Fixture address',now(),now()) ON CONFLICT(public_id) DO NOTHING`,
    [id, participantId, "+1202555010" + person]);
    await owner.query(`INSERT INTO submissions(id,public_id,participant_id,round_id,slot,status,submitted_at,updated_at)
      SELECT $1,$2,id,$3,$4,'SUBMITTED',now(),now() FROM participants WHERE public_id=$5`, [randomUUID(), "RIO-DEMO-" + randomUUID(), roundIds[week-1], slot, participantId]);
  }
  let at = Date.parse("2030-01-01T00:00:00Z");
  const app = express();
  const token = randomBytes(32).toString("base64url");
  const phone = "+12025550106";
  const now = () => at;
  const expiresAt = Date.parse("2030-01-08T01:00:00Z");
  const openRound = privateCompetitionRound(photoWriter, roundIds, (roundId) => createPrivatePhotoSubmissions({
    prisma: photoWriter, roundId, now, allowParticipant: () => true,
  }), now, true, true);
  const uploads = privatePhotoRoutes(undefined, {
    token, expiresAt, origin: "http://127.0.0.1:4401", now, openRound, privateMemberLookup: true, profileDb: photoWriter,
  });
  app.use("/private", createPrivateRegistrationApp(photoWriter.participant, {
    token, expiresAt, demoDeadline: expiresAt, readDeadline: () => demoAccessDeadline(photoWriter, expiresAt),
    clientWorkflow: true, flexibleSynthetic: true, fixtures: new Set([phone]),
  }, now, uploads, undefined, undefined, openRound));
  app.use("/participant", participantResults(reader, false, { certificates: "winners" }, true, true));
  app.use("/scored-participant", participantResults(photoWriter, false, { certificates: "winners" }, true, true, true));
  app.get("/scored-public", async (_request,response) => response.json(await publicClientResults(photoWriter,true)));
  app.get("/public", async (_request,response) => response.json(await publicClientResults(reader)));
  app.use((request,response,next) => {
    if (request.get("X-Fixture-Role") === "none") return next();
    response.locals.staff = request.get("X-Fixture-Role") === "judge"
      ? { role: "JUDGE", email: "judge-test@example.invalid", id: judgeId, version: 1 }
      : { role: "ADMIN", email: "admin-test@example.invalid" };
    next();
  });
  app.use(competitionDraftRoutes(writer));
  app.use(clientWorkflowRoutes(writer, () => at, expiresAt, { publish: true, certificates: "winners" }));
  app.use("/scored",clientWorkflowRoutes(writer, () => at, undefined, { publish: true, certificates: "winners" },true));
  app.use((error, _req,res,_next) => res.status(500).json({ reason: error.message }));
  const server = app.listen(0, "127.0.0.1");
  await once(server,"listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (path, input, role = "admin", status = 200) => {
    const response = await fetch(base+path, input === undefined ? { headers: { "X-Fixture-Role": role } } : {
      method: "POST", headers: { "X-Fixture-Role": role, "Content-Type": "application/json" }, body: JSON.stringify(input),
    });
    if (response.status !== status) assert.fail(`${path}: expected ${status}, got ${response.status} ${await response.text()}`);
    return response;
  };
  const day = (date,hour = 0) => `2030-01-${String(date).padStart(2,"0")}T${String(hour).padStart(2,"0")}:00:00Z`;
  const schedule = { startsAt: day(1), endsAt: day(8), finalOpensAt: day(5), finalClosesAt: day(6), resultsAt: day(7),
    weeks: [1,2,3].map((week) => ({ week, opensAt: day(week), closesAt: day(week,12), publishAfter: day(week,13), limit: week === 1 ? 1 : 2 })) };
  await t.test("competition drafts keep independent 2, 3 and 4 round schedules and reject stale or unauthorized writes",async () => {
    const original = (await owner.query("SELECT id,number,opens_at,closes_at FROM rounds ORDER BY number")).rows;
    const active = await (await call("/public")).json();
    const drafts = [];
    const fourWeeks = [...schedule.weeks,{ week:4, opensAt:day(4), closesAt:day(4,12), publishAfter:day(4,13), limit:7 }];
    for (const count of [2,3,4]) {
      const input = { ...schedule,name:"Fixture competition " + count,winnerCount:count,weeks:fourWeeks.slice(0,count),
        giftHamper:count === 4 ? "Fixture hamper" : undefined,
        prizes:count === 4 ? [{ position:2,title:"Fixture prize",details:"Fixture details",visible:true }] : [] };
      await call("/competitions",input,"judge",403);
      const created = await (await call("/competitions",input,"admin",201)).json();
      drafts.push({ created,input });
      const saved = await (await call("/competitions/"+created.id)).json();
      assert.equal(saved.weeks.length,count);
      assert.equal(saved.winnerCount,count);
      assert.equal(saved.status,"DRAFT");
      assert.equal(saved.giftHamper,input.giftHamper ?? null);
      assert.deepEqual(saved.prizes,input.prizes);
    }
    await call("/competitions",undefined,"none",403);
    await call("/competitions/"+drafts[0].created.id,undefined,"judge",403);
    await call("/competitions/"+randomUUID(),undefined,"admin",404);
    const { created,input } = drafts[2];
    const editPath = "/competitions/"+created.id;
    const overlap = await call(editPath,{ ...input,revision:1,weeks:[input.weeks[0],{ ...input.weeks[1],opensAt:day(1,1) }] },"admin",422);
    assert.match((await overlap.json()).fields["opens-2"],/overlap/i);
    const updates = [2,3].map((count) => fetch(base+editPath,{
      method:"POST",headers:{ "X-Fixture-Role":"admin","Content-Type":"application/json" },
      body:JSON.stringify({ ...input,revision:1,weeks:input.weeks.slice(0,count) }),
    }));
    const responses = await Promise.all(updates);
    assert.deepEqual(responses.map(({ status }) => status).sort(),[200,409]);
    const edited = await (await call(editPath)).json();
    assert.equal(edited.revision,2);
    assert.equal(edited.weeks.length,responses[0].ok ? 2 : 3);
    assert.deepEqual(edited.prizes,input.prizes);
    const badPrize = await call(editPath,{ ...input,revision:2,prizes:[{ position:1,title:"",visible:true }] },"admin",422);
    assert.match((await badPrize.json()).fields["prize-title-1"],/title or details/i);
    assert.equal((await (await call("/competitions/"+drafts[1].created.id)).json()).weeks.length,3);
    await call(editPath+"/activate",{},"admin",404);
    await assert.rejects(writer.$executeRaw`UPDATE public.competitions SET status='ACTIVE' WHERE id=${created.id}::uuid`,/permission denied/i);
    assert.deepEqual((await owner.query("SELECT id,number,opens_at,closes_at FROM rounds ORDER BY number")).rows,original);
    assert.deepEqual(await (await call("/public")).json(),active);
  });
  await call("/workflow/schedule",schedule,"judge",403);
  await call("/workflow/schedule",schedule);
  const overDeadline = await call("/workflow/schedule",{ ...schedule, endsAt: day(9) },"admin",422);
  assert.match((await overDeadline.json()).fields.endsAt,/deadline/i);
  const extendedDemoSchedule = { ...schedule, endsAt: day(9), accessUntil: day(10), winnerCount: 2,
    weeks: schedule.weeks.map((week) => week.week === 2
      ? { ...week, opensAt: day(1,12), publishAfter: day(2,14), limit: 4 } : week) };
  const overlap = { ...extendedDemoSchedule, weeks: extendedDemoSchedule.weeks.map((week) => week.week === 2 ? { ...week, opensAt: day(1,11) } : week) };
  const invalid = await call("/workflow/schedule",overlap,"admin",422);
  assert.match((await invalid.json()).fields["opens-2"],/overlap/i);
  await call("/workflow/schedule",extendedDemoSchedule,"judge",403);
  await call("/workflow/schedule",extendedDemoSchedule);
  const persisted = await (await call("/workflow")).json();
  assert.equal(persisted.winnerCount,2);
  assert.equal(Date.parse(persisted.deadline),Date.parse(day(10)));
  assert.equal(persisted.weeks[1].limit,4);
  assert.equal(Date.parse(persisted.weeks[1].publishAfter),Date.parse(day(2,14)));
  const independentReader = new PrismaClient({ adapter: new PrismaPg({ ...target,database,user:"rio_demo_photo_writer" }) });
  try {
    assert.equal(await demoAccessDeadline(independentReader,expiresAt),Date.parse(day(10)));
  } finally {
    await independentReader.$disconnect();
  }
  const probe = () => fetch(base+"/private/api/client-demo",{headers:{Authorization:"Bearer "+token}});
  assert.equal((await (await probe()).json()).expiresAt,Date.parse(day(10)));
  await call("/workflow/schedule",{ ...schedule,accessUntil:new Date(expiresAt).toISOString(),winnerCount:3 });
  await owner.query("SELECT setval('public.participant_registration_id_seq', 3)");
  const register = (input) => fetch(base + "/private/api/registrations", { method: "POST", headers: {
    Authorization: "Bearer " + token, Origin: "http://127.0.0.1:4401", "Content-Type": "application/json",
  }, body: JSON.stringify({ fullName: "Synthetic Participant", relation: "Synthetic Relative", age: 30, whatsapp: phone,
    locality: "Fixture locality", address: "Line one\nLine two", accepted: true, eligible: true, ...input }) });
  assert.equal((await register({})).status,422);
  assert.equal((await register({ instagramConfirmed: true, photoUsageConsent: false })).status,201);
  const saved = (await owner.query("SELECT address,instagram_confirmed_at,photo_usage_consent,photo_usage_recorded_at FROM participants WHERE whatsapp=$1",[phone])).rows[0];
  assert.equal(saved.address,"Line one\nLine two");
  assert.ok(saved.instagram_confirmed_at && saved.photo_usage_recorded_at);
  assert.equal(saved.photo_usage_consent,false);
  const member = (input, authorized = true) => fetch(base + "/private/api/private-photo-submissions/member-status", {
    method: "POST", headers: { ...(authorized ? { Authorization: "Bearer " + token } : {}),
      Origin: "http://127.0.0.1:4401", "Content-Type": "application/json" }, body: JSON.stringify(input),
  });
  const existing = { whatsapp: "+12025550101", publicId: "RIO001" };
  assert.equal((await member(existing,false)).status,401);
  assert.equal((await member({...existing,whatsapp:phone})).status,401);
  assert.deepEqual((await (await member(existing)).json()).missingProfile,{address:false,instagram:true,consent:true});
  assert.equal((await member({...existing,profile:{instagramConfirmed:false,photoUsageConsent:false}})).status,422);
  assert.deepEqual((await (await member({...existing,profile:{instagramConfirmed:true,photoUsageConsent:true,address:"Do not overwrite"}})).json())
    .missingProfile,{address:false,instagram:false,consent:false});
  const updated = (await owner.query("SELECT address,photo_usage_consent FROM participants WHERE public_id='RIO001'")).rows[0];
  assert.deepEqual(updated,{address:"Fixture address",photo_usage_consent:true});
  const shortlist = (entry, action="shortlist", status=200) => call("/workflow/entry/"+entry,{ action },"judge",status);
  await shortlist("RIO001-W2-01","shortlist",409);
  await shortlist("RIO001-W1-01");
  await call("/workflow/shortlist/1/publish",{},"admin",409);
  at = Date.parse(day(1,14));
  assert.equal((await register({ instagramConfirmed: true })).status,409);
  await Promise.all([shortlist("RIO001-W1-01"),shortlist("RIO001-W1-02")]);
  assert.equal((await owner.query("SELECT count(*)::int AS count FROM shortlist_reviews WHERE round_id=$1 AND shortlisted",[roundIds[0]])).rows[0].count,1);
  await shortlist("RIO002-W1-01","shortlist",409);
  await shortlist("RIO001-W1-02");
  await shortlist("RIO002-W1-01","remove");
  assert.deepEqual((await (await call("/public")).json()).weeks[0].entries,[]);
  await call("/workflow/shortlist/1/publish",{});
  await shortlist("RIO001-W1-01","shortlist",409);
  for (const [week, entries] of [[2,["RIO001-W2-01","RIO002-W2-01"]],[3,["RIO003-W3-01"]]]) {
    at = Date.parse(day(week,14));
    await Promise.all(entries.map((id) => shortlist(id)));
    await call(`/workflow/shortlist/${week}/publish`,{});
  }
  const update = (entry, mark, version = 0, role = "judge", status = 200, finalize = true) => call("/workflow/entry/"+entry,{
    action: "score", scale: "weighted-tenths-v1", marks: Object.fromEntries(["creativity","precision","symmetry","skill","appeal"].map(key=>[key,mark])),
    version, finalize, comments: "", reason: "Correct fixture marks",
  },role,status);
  await update("RIO001-W1-02",82,0,"judge",409);
  at = Date.parse(day(5,1));
  await update("RIO001-W1-02",82,0,"admin",403);
  await update("RIO001-W1-01",99,0,"judge",409);
  await update("RIO001-W1-02",82);
  await update("RIO001-W2-01",94,0,"judge",200,false);
  await update("RIO001-W2-01",95,1);
  await update("RIO001-W2-01",95,1,"judge",409);
  await update("RIO002-W2-01",78);
  await update("RIO003-W3-01",50);
  const overview = await (await call("/workflow")).json();
  assert.deepEqual(overview.ranking.map(row=>[row.participantId,row.entryIds,row.average]),[
    ["RIO001",["RIO001-W2-01"],9.5],["RIO002",["RIO002-W2-01"],7.8],["RIO003",["RIO003-W3-01"],5],
  ]);
  const selections = overview.ranking.map(row=>row.entryIds[0]);
  at=Date.parse(day(6,1));
  await call("/workflow/final",{action:"save",version:0,entryIds:[selections[0],selections[0],selections[2]],resolution:""},"admin",422);
  await call("/workflow/final",{action:"save",version:0,entryIds:selections,resolution:""});
  await call("/workflow/final",{action:"approve",version:1});
  await call("/workflow/final",{action:"publish",version:2},"admin",409);
  at=Date.parse(day(7,1));
  await call("/workflow/final",{action:"publish",version:2});
  await update("RIO001-W2-01",50,2);
  const published=await (await call("/public")).json();
  assert.deepEqual(published.winners.map(item=>item.submissionId),selections);
  await call("/participant/certificate",{whatsapp:"+12025550102",publicId:"RIO001",week:"FINAL"},"admin",401);
  const pdf = await call("/participant/certificate",{whatsapp:"+12025550101",publicId:"RIO001",week:"FINAL"});
  assert.match(pdf.headers.get("content-disposition"),/DEMO-2026-FINAL-P1-RIO001/);
  const revised = await (await call("/workflow")).json();
  assert.equal(revised.publication.state,"DRAFT");
  assert.equal(revised.ranking[0].entryIds[0],"RIO001-W1-02");
  const version = revised.publication.version;
  await call("/workflow/final",{action:"save",version,entryIds:revised.ranking.map(row=>row.entryIds[0]),resolution:""});
  await call("/workflow/final",{action:"approve",version:version+1});
  await call("/workflow/final",{action:"publish",version:version+2});
  await call("/workflow/final",{action:"publish",version:version+2});
  assert.equal((await (await call("/public")).json()).winners[0].submissionId,"RIO001-W1-02");
  assert.equal((await owner.query("SELECT count(*)::int AS count FROM final_result_versions WHERE state='PUBLISHED'")).rows[0].count,2);
  assert.equal((await owner.query("SELECT count(*)::int AS count FROM judge_scores")).rows[0].count,0);
  const scored = (path, input, role, status) => call("/scored/workflow"+path,input,role,status);
  const marks = (value) => Object.fromEntries(["creativity","precision","symmetry","skill","appeal"].map(key=>[key,value]));
  const mark = (id, value, version = 0, finalize = true, status = 200) => scored("/entry/"+id,{
    action:"score",scale:"weighted-tenths-v1",marks:marks(value),version,finalize,comments:"",
    reason:"Synthetic requested correction",
  },"judge",status);
  const week = async (number) => (await scored(`/shortlist/${number}`)).json();
  at=Date.parse(day(1,1));
  await mark("RIO001-W2-01",87,0,false);
  assert.equal((await (await scored("/entry/RIO001-W2-01",undefined,"judge")).json()).status,"Draft Score");
  await mark("RIO001-W2-01",101,1,true,422);
  await mark("RIO001-W2-01",90,1);
  await mark("RIO001-W2-01",80,1,true,409);
  await mark("RIO002-W2-01",80);
  await scored("/shortlist/2/approve",{version:0},"judge",403);
  await scored("/shortlist/2/approve",{version:0},"admin",409);
  await mark("RIO001-W1-01",95);
  await mark("RIO001-W1-02",82);
  assert.equal((await week(1)).pending,1);
  at=Date.parse(day(1,14));
  await scored("/shortlist/1/approve",{version:0},"admin",409);
  await mark("RIO002-W1-01",95);
  assert.deepEqual((await week(1)).recommended,["RIO001-W1-01"]);
  assert.deepEqual((await week(1)).entries.map(({ score })=>score),[9.5,9.5,8.2]);
  await scored("/shortlist/1/publish",{version:0},"admin",409);
  await scored("/shortlist/1/select",{version:0,entryIds:["RIO001-W1-02"]},"admin",422);
  await scored("/shortlist/1/select",{version:0,entryIds:["RIO001-W1-01"]},"judge",403);
  await scored("/shortlist/1/select",{version:0,entryIds:["RIO001-W1-01"]});
  assert.deepEqual((await week(1)).selected,["RIO001-W1-01"]);
  assert.deepEqual((await (await call("/scored-public")).json()).weeks[0].entries,[]);
  await scored("/shortlist/1/publish",{version:1});
  const person={whatsapp:"+12025550101",publicId:"RIO001"};
  const personal = async () => (await call("/scored-participant/updates",person)).json();
  assert.deepEqual((await personal()).entries.map(({status})=>status),["SHORTLISTED","NOT_SHORTLISTED","PENDING"]);
  await call("/scored-participant/certificate",{...person,week:"FINAL"},"admin",200);
  await call("/scored-participant/certificate",{...person,week:1},"admin",404);
  await call("/scored-participant/updates",{...person,whatsapp:"+12025550102"},"admin",401);
  const revisedSchedule = {...schedule,weeks:schedule.weeks.map((row)=>row.week===3?{...row,limit:7}:row)};
  await scored("/schedule",revisedSchedule,"judge",403);
  await scored("/schedule",{...revisedSchedule,weeks:revisedSchedule.weeks.map((row)=>row.week===1?{...row,limit:2}:row)},"admin",409);
  await scored("/schedule",revisedSchedule);
  assert.equal((await week(3)).limit,7);
  at=Date.parse(day(2,14));
  assert.deepEqual((await week(2)).recommended,["RIO001-W2-01","RIO002-W2-01"]);
  await scored("/shortlist/2/select",{version:0,entryIds:["RIO001-W2-01","RIO002-W2-01"]});
  await mark("RIO002-W2-01",81,1);
  await scored("/shortlist/2/publish",{version:1},"admin",409);
  await scored("/shortlist/2/select",{version:2,entryIds:["RIO001-W2-01","RIO002-W2-01"]});
  await scored("/shortlist/2/publish",{version:3});
  assert.deepEqual((await (await scored("")).json()).ranking,[]);
  at=Date.parse(day(3,14));
  await mark("RIO003-W3-01",70);
  await scored("/shortlist/3/select",{version:0,entryIds:["RIO003-W3-01"]});
  await scored("/shortlist/3/publish",{version:1});
  const combined = await (await scored("")).json();
  assert.deepEqual(combined.ranking.map(row=>[row.participantId,row.entryIds,row.average]),[
    ["RIO001",["RIO001-W1-01"],9.5],["RIO002",["RIO002-W2-01"],8.1],["RIO003",["RIO003-W3-01"],7],
  ]);
  await mark("RIO001-W1-01",64,1);
  assert.equal((await (await scored("")).json()).ranking[0].average,9.5);
  assert.equal((await week(1)).state,"REVIEW");
  assert.equal((await (await scored("/entry/RIO001-W1-01",undefined,"judge")).json()).history.length,2);
  const finalIds = combined.ranking.map((row) => row.entryIds[0]);
  const finalVersion = combined.publication.version;
  at=Date.parse(day(5,1));
  await scored("/final",{action:"save",version:finalVersion,entryIds:finalIds,resolution:""},"judge",403);
  await scored("/final",{action:"save",version:finalVersion,entryIds:[finalIds[0],finalIds[0],finalIds[2]],resolution:""},"admin",422);
  await scored("/final",{action:"save",version:finalVersion,entryIds:finalIds,resolution:""});
  await scored("/final",{action:"approve",version:finalVersion+1});
  await scored("/final",{action:"publish",version:finalVersion+2},"admin",409);
  at=Date.parse(day(7,1));
  await scored("/final",{action:"publish",version:finalVersion+2});
  await scored("/final",{action:"publish",version:finalVersion+2});
  assert.deepEqual((await (await scored("")).json()).published.map(({ submissionId }) => submissionId),finalIds);
  const winner = await personal();
  assert.deepEqual(winner.final,{published:true,place:1,certificate:true});
  assert.match((await call("/scored-participant/certificate",{...person,week:"FINAL"})).headers.get("content-type"),/application\/pdf/);
}
