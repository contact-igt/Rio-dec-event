import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { registrationDemoConfig } from "../lib/demo-access.ts";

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
