import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { resolveAdminUpstream } from "../lib/upstream.ts";

test("local admin connects only to the supported loopback ports", () => {
  assert.deepEqual(resolveAdminUpstream({}), { base: "http://127.0.0.1:4002/api/admin" });
  assert.deepEqual(resolveAdminUpstream({ RIO_ADMIN_UPSTREAM_PORT: "4402" }), { base: "http://127.0.0.1:4402/api/admin" });
  assert.throws(() => resolveAdminUpstream({ RIO_ADMIN_UPSTREAM_PORT: "5432" }));
});

test("hosted admin requires separate exact HTTPS origins and a server credential", () => {
  const token = randomBytes(32).toString("hex");
  const config = {
    VERCEL: "1", VERCEL_ENV: "production", RIO_ADMIN_DEPLOYMENT: "vercel",
    RIO_ADMIN_SITE_ORIGIN: "https://admin.example.test",
    RIO_ADMIN_UPSTREAM_ORIGIN: "https://gateway.example.test",
    RIO_ADMIN_PROXY_TOKEN: token,
  };
  assert.deepEqual(resolveAdminUpstream(config), {
    base: "https://gateway.example.test/api/admin", siteOrigin: "https://admin.example.test", authorization: `Bearer ${token}`,
  });
  assert.equal(resolveAdminUpstream({ ...config, RIO_ADMIN_UPSTREAM_ORIGIN: "https://13.239.85.156" }).base,
    "https://13.239.85.156/api/admin");
  for (const overrides of [
    { VERCEL_ENV: "preview" }, { VERCEL_ENV: undefined }, { RIO_ADMIN_DEPLOYMENT: undefined },
    { RIO_ADMIN_PROXY_TOKEN: "" }, { RIO_ADMIN_PROXY_TOKEN: token.toUpperCase() },
    { RIO_ADMIN_UPSTREAM_PORT: "4002" }, { NODE_TLS_REJECT_UNAUTHORIZED: "0" },
    { RIO_ADMIN_UPSTREAM_ORIGIN: config.RIO_ADMIN_SITE_ORIGIN },
    { RIO_ADMIN_UPSTREAM_ORIGIN: "http://gateway.example.test" },
    { RIO_ADMIN_UPSTREAM_ORIGIN: "https://127.0.0.1" }, { RIO_ADMIN_UPSTREAM_ORIGIN: "https://app.localhost" },
    { RIO_ADMIN_UPSTREAM_ORIGIN: "https://13.239.85.157" }, { RIO_ADMIN_UPSTREAM_ORIGIN: "https://13.239.85.156:443" },
    { RIO_ADMIN_SITE_ORIGIN: "https://13.239.85.156" }, { RIO_ADMIN_UPSTREAM_ORIGIN: "https://0x0def559c" },
    { RIO_ADMIN_UPSTREAM_ORIGIN: "https://gateway.example.test:4002" },
    { RIO_ADMIN_UPSTREAM_ORIGIN: "https://user@gateway.example.test" },
    { RIO_ADMIN_UPSTREAM_ORIGIN: "https://gateway.example.test/api/admin" },
  ]) assert.throws(() => resolveAdminUpstream({ ...config, ...overrides }));
});
