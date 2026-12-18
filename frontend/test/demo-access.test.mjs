import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { demoAccessDenial, hostedDemoAccess, registrationDemoConfig, registrationGatewayOrigin, registrationRequestOrigin } from "../lib/demo-access.ts";

test("hosted registration allows only the approved IP literal as a gateway", () => {
  const config = {
    VERCEL: "1", VERCEL_ENV: "production", RIO_REGISTRATION_DEPLOYMENT: "vercel",
    RIO_REGISTRATION_SITE_ORIGIN: "https://registration.example.test",
    RIO_REGISTRATION_UPSTREAM_ORIGIN: "https://13.239.85.156",
    RIO_REGISTRATION_PROXY_TOKEN: randomBytes(32).toString("hex"),
    RIO_DEMO_ACCESS_USER: "synthetic-test", RIO_DEMO_ACCESS_PASSWORD: randomBytes(24).toString("hex"),
  };
  assert.equal(registrationDemoConfig(config).upstream, config.RIO_REGISTRATION_UPSTREAM_ORIGIN);
  assert.equal(registrationDemoConfig({ ...config, RIO_REGISTRATION_UPSTREAM_ORIGIN: "https://api.example.test" }).upstream, "https://api.example.test");
  for (const RIO_REGISTRATION_UPSTREAM_ORIGIN of [
    "https://13.239.85.157", "https://127.0.0.1", "https://169.254.169.254", "https://13.239.85.156:443",
    "https://13.239.85.156/", "https://0x0def559c", "http://13.239.85.156", "https://user@13.239.85.156",
  ]) assert.throws(() => registrationDemoConfig({ ...config, RIO_REGISTRATION_UPSTREAM_ORIGIN }));
  assert.throws(() => registrationDemoConfig({ ...config, RIO_REGISTRATION_SITE_ORIGIN: config.RIO_REGISTRATION_UPSTREAM_ORIGIN }));
  assert.throws(() => registrationDemoConfig({ ...config, NODE_TLS_REJECT_UNAUTHORIZED: "0" }));
});

test("passwordless access requires the authenticated isolated status and stops at the deadline", async (t) => {
  const config = registrationDemoConfig({
    RIO_REGISTRATION_DEPLOYMENT: "vercel", RIO_REGISTRATION_SITE_ORIGIN: "https://registration.example.test",
    RIO_REGISTRATION_UPSTREAM_ORIGIN: "https://13.239.85.156",
    RIO_REGISTRATION_PROXY_TOKEN: randomBytes(32).toString("hex"),
    RIO_DEMO_ACCESS_USER: "synthetic-test", RIO_DEMO_ACCESS_PASSWORD: randomBytes(24).toString("hex"),
  });
  const request = new Request(config.site, { headers: { Host: new URL(config.site).host } });
  assert.equal(registrationGatewayOrigin(config, false), config.site);
  assert.equal(demoAccessDenial(new Request(config.site, { headers: { host: "rio-dec-event.vercel.app" } }), config).status, 404);
  let status;
  let payload = { enabled: true };
  const fetch = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, config.upstream + "/api/private-test/status");
    assert.equal(options.headers.Authorization, "Bearer " + config.token);
    assert.equal(options.redirect, "error");
    return Response.json(payload, { status });
  });
  assert.equal((await hostedDemoAccess(request, config)).denial.status, 401);
  payload = { enabled: true, demoDeadline: Date.now() + 30_000 };
  assert.equal((await hostedDemoAccess(request, config)).demo, true);
  status = 403;
  assert.equal((await hostedDemoAccess(request, config)).denial.status, 403);
  status = 200;
  payload.demoDeadline = Date.now();
  assert.equal((await hostedDemoAccess(request, config)).denial.status, 403);
  status = 503;
  const unavailable = (await hostedDemoAccess(request, config)).denial;
  assert.equal(unavailable.status, 503);
  assert.equal(unavailable.headers.get("WWW-Authenticate"), null);
  const wrongHost = new Request(config.site, { headers: { Host: "other.example.test" } });
  assert.equal((await hostedDemoAccess(wrongHost, config)).denial.status, 404);
  assert.equal(fetch.mock.callCount(), 5);
});

test("official client access requires an official gateway and cannot fall back to a demo", async (t) => {
  const site = "https://event.riochildrenshospital.com";
  const config = registrationDemoConfig({
    RIO_REGISTRATION_PROFILE:"official",RIO_REGISTRATION_DEPLOYMENT:"vercel",VERCEL_ENV:"production",
    RIO_REGISTRATION_SITE_ORIGIN:site,RIO_REGISTRATION_UPSTREAM_ORIGIN:"https://13.239.85.156",
    RIO_REGISTRATION_PROXY_TOKEN:randomBytes(32).toString("hex"),
  });
  const request = new Request(site,{ headers:{ host:new URL(site).host } });
  t.mock.method(globalThis,"fetch",async () => Response.json({ enabled:true,demoDeadline:Date.now()+60000 }));
  assert.equal((await hostedDemoAccess(request,config)).denial.status,503);
  globalThis.fetch.mock.mockImplementation(async () => Response.json({ enabled:true,official:true }));
  for (const origin of [site, "https://rio-dec-event.vercel.app"]) {
    assert.equal((await hostedDemoAccess(new Request(origin, { headers: { host: new URL(origin).host } }), config)).official, true);
  }
  assert.equal((await hostedDemoAccess(new Request(site,{ headers:{ host:"other.example.test" } }),config)).denial.status,404);
});

test("official access accepts only the two exact production hosts regardless of the configured production origin", () => {
  const custom = "https://event.riochildrenshospital.com";
  const stable = "https://rio-dec-event.vercel.app";
  const environment = {
    RIO_REGISTRATION_PROFILE:"official", RIO_REGISTRATION_DEPLOYMENT:"vercel", VERCEL_ENV:"production",
    RIO_REGISTRATION_UPSTREAM_ORIGIN:"https://13.239.85.156",
    RIO_REGISTRATION_PROXY_TOKEN:randomBytes(32).toString("hex"),
  };
  for (const site of [custom, stable]) {
    const config = registrationDemoConfig({ ...environment, RIO_REGISTRATION_SITE_ORIGIN:site });
    for (const origin of [custom, stable]) {
      const request = new Request(origin,{ headers:{ host:new URL(origin).host } });
      assert.equal(registrationRequestOrigin(request,config),origin);
      assert.equal(demoAccessDenial(request,config),undefined);
    }
    assert.equal(registrationGatewayOrigin(config, true), stable);
    for (const host of ["rio-dec-event-preview.vercel.app", "event.riochildrenshospital.com.example.test",
      "rio-dec-event.vercel.app:443", "event.riochildrenshospital.com,rio-dec-event.vercel.app", "unrelated.example.test"]) {
      const request = new Request(site,{ headers:{ host, "x-forwarded-host":new URL(site).host } });
      assert.equal(demoAccessDenial(request,config).status,404);
    }
  }
  assert.throws(() => registrationDemoConfig({ ...environment, RIO_REGISTRATION_SITE_ORIGIN:"https://unrelated.example.test" }));
  assert.throws(() => registrationDemoConfig({ ...environment, RIO_REGISTRATION_SITE_ORIGIN:stable + "/" }));
  assert.throws(() => registrationDemoConfig({ ...environment, RIO_REGISTRATION_SITE_ORIGIN:stable, VERCEL_ENV:"preview" }));
});

test("automatic mode allows either approved host only for a verified official upstream", async (t) => {
  const custom = "https://event.riochildrenshospital.com";
  const stable = "https://rio-dec-event.vercel.app";
  const config = registrationDemoConfig({
    RIO_REGISTRATION_DEPLOYMENT:"vercel", VERCEL_ENV:"production",
    RIO_REGISTRATION_SITE_ORIGIN:custom, RIO_REGISTRATION_UPSTREAM_ORIGIN:"https://13.239.85.156",
    RIO_REGISTRATION_PROXY_TOKEN:randomBytes(32).toString("hex"),
    RIO_DEMO_ACCESS_USER:"synthetic-test", RIO_DEMO_ACCESS_PASSWORD:randomBytes(24).toString("hex"),
  });
  const request = new Request(stable, { headers: { host:new URL(stable).host, Authorization:`Basic ${config.credentials}` } });
  const fetch = t.mock.method(globalThis,"fetch",async () => Response.json({ enabled:true,official:true }));
  assert.equal((await hostedDemoAccess(request,config)).official,true);
  assert.equal(registrationRequestOrigin(request,config,true),stable);
  assert.equal(registrationGatewayOrigin(config,true),stable);
  assert.equal(registrationGatewayOrigin(config,false),custom);
  for (const payload of [{ enabled:true }, { enabled:true,demoDeadline:Date.now()+60_000 },
    { enabled:true,official:true,demoDeadline:Date.now()+60_000 }, { enabled:false,official:true }]) {
    fetch.mock.mockImplementation(async () => Response.json(payload));
    assert.equal((await hostedDemoAccess(request,config)).denial.status,404);
  }
  const calls = fetch.mock.callCount();
  const wrong = new Request(stable,{ headers:{ host:"rio-dec-event-preview.vercel.app" } });
  assert.equal((await hostedDemoAccess(wrong,config)).denial.status,404);
  assert.equal(fetch.mock.callCount(),calls);
});
