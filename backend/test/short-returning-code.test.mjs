import assert from "node:assert/strict";
import { test } from "node:test";
import { randomBytes } from "node:crypto";
import express from "express";
import { issueShortCode, shortCodeHash, shortReturningCode } from "../src/short-returning-code.ts";
import { registrationRouter } from "../src/registration.ts";
import { privateReturningCodes } from "../src/returning-code-recovery.ts";

test("short codes use eight digits, keyed hashes, and retry a detected collision", async () => {
  const key = randomBytes(32);
  let lookups = 0;
  let stored;
  const db = {
    $queryRaw: async (strings) => {
      if (strings.join("").includes("pg_advisory")) return [];
      return [{present: ++lookups === 1}];
    },
    $executeRaw: async (_strings, _id, digest) => {stored=digest;},
  };
  const code=await issueShortCode(db,key,"00000000-0000-4000-8000-000000000001");
  assert.match(code,shortReturningCode);
  assert.equal(lookups,2);
  assert.deepEqual(stored,shortCodeHash(key,code));
  assert.notDeepEqual(stored,shortCodeHash(randomBytes(32),code));
  assert.match("00001234",shortReturningCode);
});

test("short code verification binds to the mobile, throttles guesses, and preserves legacy proof", async t => {
  const key=randomBytes(32), phone="+919876543210", code="00001234";
  const db={
    $queryRaw:async (strings,...values)=>{
      if(strings.join("").includes("WHERE c.code_hash=")){
        return Buffer.isBuffer(values[0]) && values[0].equals(shortCodeHash(key,code)) && values[1]===phone
          ? [{publicId:"RIO123"}] : [];
      }
      return values[0]===phone ? [{replacement:null}] : [];
    },
  };
  const app=express();
  app.use(privateReturningCodes(db,true,true,key));
  const server=app.listen(0,"127.0.0.1");
  t.after(()=>server.close());
  await new Promise(resolve=>server.once("listening",resolve));
  const verify=body=>fetch("http://127.0.0.1:"+server.address().port+"/verify",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  const valid=await verify({whatsapp:phone,code});
  assert.equal(valid.status,200);
  assert.deepEqual(await valid.json(),{publicId:"RIO123"});
  assert.equal((await verify({whatsapp:"+919876543211",code})).status,401);
  assert.equal((await verify({whatsapp:phone,publicId:"RIO001",code:"RIO001."+"a".repeat(43),legacy:true})).status,204);
  for(let i=0;i<19;i++) assert.equal((await verify({whatsapp:phone,code:"99999999"})).status,401);
  assert.equal((await verify({whatsapp:phone,code:"99999999"})).status,429);
});


test("an official cached form is asked to refresh before any registration write", async t => {
  const origin = "https://event.riochildrenshospital.com";
  const rejectWrite = () => assert.fail("A stale form must not reach a database write");
  const app = express();
  app.use(registrationRouter(origin, { create: rejectWrite }, {
    requireActiveWindow: (_request, _response, next) => next(),
    allowFixture: () => true,
    scopedRegistration: { official: true, shortCodeKey: randomBytes(32), db: { $transaction: rejectWrite } },
  }));
  const server = app.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await new Promise(resolve => server.once("listening", resolve));
  const response = await fetch("http://127.0.0.1:" + server.address().port, {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({
      fullName: "RIO Synthetic Participant", age: 30, whatsapp: "+919876543210",
      locality: "RIO Test Locality", address: "RIO Test Address", accepted: true, eligible: true,
    }),
  });
  assert.equal(response.status, 409);
  assert.equal((await response.json()).code, "REGISTRATION_REFRESH_REQUIRED");
});

test("short code reservation and rotation use a real isolated unique index and transactional rollback", {
  skip: !process.env.RIO_PRIVATE_TEST_PG_BIN, timeout: 90000,
}, async t => {
  const { mkdtemp, writeFile, readFile, rm }=await import("node:fs/promises");
  const { join }=await import("node:path");
  const { tmpdir }=await import("node:os");
  const { execFileSync }=await import("node:child_process");
  const { createServer }=await import("node:net");
  const { once }=await import("node:events");
  const { default: pg }=await import("pg");
  const { PrismaPg }=await import("@prisma/adapter-pg");
  const { PrismaClient }=await import("../src/generated/prisma/client.ts");
  const directory=await mkdtemp(join(tmpdir(),"rio-short-code-pg-"));
  const data=join(directory,"db"), password=randomBytes(24).toString("hex"), role="rio_test_owner";
  let started=false, owner, db;
  const run=(name,args,stdio="pipe")=>execFileSync(join(process.env.RIO_PRIVATE_TEST_PG_BIN,name+(process.platform==="win32"?".exe":"")),args,{stdio,timeout:30000});
  t.after(async()=>{
    await db?.$disconnect();
    await owner?.end();
    if(started)run("pg_ctl",["-D",data,"-m","fast","-w","stop"]);
    await rm(directory,{recursive:true,force:true});
  });
  const probe=createServer().listen(0,"127.0.0.1");
  await once(probe,"listening");
  const port=probe.address().port;
  await new Promise(resolve=>probe.close(resolve));
  await writeFile(join(directory,"pw"),password);
  run("initdb",["-D",data,"-U",role,"-A","scram-sha-256","--pwfile",join(directory,"pw"),"--no-locale"]);
  run("pg_ctl",["-D",data,"-l",join(directory,"log"),"-o",`-h 127.0.0.1 -p ${port}`,"-w","start"],"ignore");
  started=true;
  const config={host:"127.0.0.1",port,database:"postgres",user:role,password,ssl:false};
  owner=new pg.Client(config); await owner.connect();
  await owner.query("CREATE TABLE participants(id uuid PRIMARY KEY); CREATE TABLE returning_code_replacements(participant_id uuid PRIMARY KEY REFERENCES participants(id),code_hash bytea NOT NULL)");
  await owner.query(await readFile(new URL("../prisma/migrations/20261218180000_unique_returning_code_hash/migration.sql",import.meta.url),"utf8"));
  const a="00000000-0000-4000-8000-000000000001", b="00000000-0000-4000-8000-000000000002";
  await owner.query("INSERT INTO participants VALUES($1),($2)",[a,b]);
  db=new PrismaClient({adapter:new PrismaPg(config)});
  const key=randomBytes(32);
  const [first, second]=await Promise.all([a,b].map(id=>db.$transaction(tx=>issueShortCode(tx,key,id))));
  assert.notEqual(first,second);
  assert.equal((await owner.query("SELECT COUNT(*)::int AS n FROM returning_code_replacements")).rows[0].n,2);
  const replacement=await db.$transaction(tx=>issueShortCode(tx,key,a,true));
  assert.notEqual(replacement,first);
  assert.deepEqual((await owner.query("SELECT code_hash FROM returning_code_replacements WHERE participant_id=$1",[a])).rows[0].code_hash,shortCodeHash(key,replacement));
  await assert.rejects(db.$transaction(async tx=>{await issueShortCode(tx,key,a,true);throw Error("rollback fixture");}),/rollback fixture/);
  assert.deepEqual((await owner.query("SELECT code_hash FROM returning_code_replacements WHERE participant_id=$1",[a])).rows[0].code_hash,shortCodeHash(key,replacement));
});


test("gateway accepts short proof for returning lookup and forwards verified identity", async t => {
  const { createPrivateWebsiteAdapterApp }=await import("../src/private-website-adapter.ts");
  const site="https://rio-dec-event.vercel.app", proxyToken=randomBytes(32).toString("hex");
  const operatorToken=randomBytes(32).toString("base64url");
  const calls=[];
  let uploadKey;
  let uploads=0;
  const {app}=createPrivateWebsiteAdapterApp({
    host:"127.0.0.1",port:4300,adapterOrigin:site, upstreamBaseUrl:"http://127.0.0.1:4001",
    upstreamOrigin:"http://127.0.0.1:4401",operatorToken,staticDir:".",participantWorkflow:true,indianMobiles:true,clientWorkflow:true,
    hosted:{gatewayOrigin:"https://13.239.85.156",token:proxyToken,returningKey:randomBytes(32).toString("base64url"),recovery:true,official:true},
  },async (url, options)=>{
    const path=new URL(url).pathname;
    if(path==="/api/official-profile") return Response.json({official:true});
    if(path==="/api/returning-codes/verify"){
      const body=JSON.parse(options.body);
      calls.push(path);
      return body.code==="00001234" && body.whatsapp==="+919876543210" ? Response.json({publicId:"RIO123"}) : new Response(null,{status:401});
    }
    if(path==="/api/private-photo-submissions/member-status"){
      assert.equal(JSON.parse(options.body).publicId,"RIO123");
      calls.push(path);return Response.json({registered:true,publicId:"RIO123",week:1,remaining:1});
    }
    if(path==="/api/registrations"){
      if (!options.headers["X-RIO-Short-Code"]) {
        return Response.json({code:"REGISTRATION_REFRESH_REQUIRED"},{status:409});
      }
      assert.equal(options.headers["X-RIO-Short-Code"],"1");
      assert.equal(Object.hasOwn(JSON.parse(options.body),"shortReturningCode"),false);
      return Response.json({publicId:"RIO124",returningCode:"00009999"},{status:201});
    }
    if(path==="/api/private-photo-submissions/grants"){
      assert.equal(JSON.parse(options.body).publicId,"RIO123");
      return Response.json({uploadGrant:"isolated-grant"});
    }
    if(path==="/api/private-photo-submissions"){
      const key=options.headers["Idempotency-Key"];
      if(uploadKey) assert.equal(key,uploadKey); else uploadKey=key;
      assert.equal(options.body.getAll("kolam").length,1);
      assert.equal(options.body.getAll("verification").length,1);
      return Response.json({publicId:"RIO-isolated",submissionId:"RIO123-W1-01",week:1,remaining:0},{status:++uploads===1?201:200});
    }
    if(path==="/api/private-results/updates"){
      assert.equal(JSON.parse(options.body).publicId,"RIO123");return Response.json({registered:true,submissions:1});
    }
    assert.fail("Unexpected isolated upstream");
  });
  const server=app.listen(0,"127.0.0.1");t.after(()=>server.close());
  await new Promise(resolve=>server.once("listening",resolve));
  const origin="http://127.0.0.1:"+server.address().port;
  const post=(path,body)=>fetch(origin+"/api/private-test/"+path,{method:"POST",headers:{
    Authorization:"Bearer "+proxyToken,Origin:site,"Content-Type":"application/json"},body:JSON.stringify(body)});
  const good=await post("member-status",{whatsapp:"9876543210",returningCode:"00001234"});
  assert.equal(good.status,200);assert.equal((await good.json()).publicId,"RIO123");
  assert.equal((await post("member-status",{whatsapp:"9876543211",returningCode:"00001234"})).status,401);
  assert.equal((await post("member-status",{whatsapp:"9876543210",returningCode:"00001234",registrationId:"RIO124"})).status,401);
  const registrationInput = {whatsapp:"9876543210",competitionId:"11111111-1111-4111-8111-111111111111",roundId:"22222222-2222-4222-8222-222222222222"};
  const stale = await post("registrations", registrationInput);
  assert.equal(stale.status, 409);
  const refresh = await stale.json();
  assert.equal(refresh.code, "REGISTRATION_REFRESH_REQUIRED");
  assert.match(refresh.message, /Refresh.*[\u0B80-\u0BFF]/);
  const registration=await post("registrations",{...registrationInput,shortReturningCode:true});
  assert.equal(registration.status,201);assert.equal((await registration.json()).returningCode,"00009999");
  assert.ok(calls.includes("/api/private-photo-submissions/member-status"));
  const status=await (await fetch(origin+"/api/private-test/status",{headers:{Authorization:"Bearer "+proxyToken}})).json();
  const body=new FormData();
  body.append("publicId","RIO123");
  body.append("kolam",new Blob(["synthetic bytes"],{type:"image/png"}),"fixture.png");
  body.append("verification",new Blob(["other synthetic bytes"],{type:"image/png"}),"fixture2.png");
  const {randomUUID}=await import("node:crypto");
  const idempotencyKey=randomUUID();
  const send=()=>fetch(origin+"/api/private-test/submissions",{method:"POST",body,headers:{
    Origin:site,"X-RIO-Demo-Ticket":status.uploadTicket,"X-RIO-Participant-Mobile":"9876543210",
    "X-RIO-Participant-Code":"00001234","Idempotency-Key":idempotencyKey,
  }});
  const first=await send();
  assert.equal(first.status,201);assert.equal((await first.json()).submissionId,"RIO123-W1-01");
  const replay=await send();assert.equal(replay.status,200);
  assert.equal((await replay.json()).submissionId,"RIO123-W1-01");
  const updates=await post("updates",{whatsapp:"9876543210",returningCode:"00001234"});
  assert.equal(updates.status,200);assert.equal((await updates.json()).submissions,1);
});
