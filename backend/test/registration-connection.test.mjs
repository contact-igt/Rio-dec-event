import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { connect as dial, createServer } from "node:net";
import { test } from "node:test";
import { registrationDatabase } from "../src/private-registration-server.ts";
import { createPrivateWebsiteAdapterApp } from "../src/private-website-adapter.ts";
import { officialDatabase } from "../test-support/official-database.mjs";

const pgBin = process.env.RIO_PRIVATE_TEST_PG_BIN;
const pause = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds).unref());

// Stands in for a tunnel that is slow to open each new database connection.
async function slowTunnel(t, port, delay) {
  const sockets = new Set();
  const server = createServer(async (socket) => {
    sockets.add(socket);
    socket.on("error", () => {});
    socket.pause();
    await pause(delay);
    if (socket.destroyed) return;
    const upstream = dial(port, "127.0.0.1");
    sockets.add(upstream);
    upstream.on("error", () => socket.destroy());
    socket.pipe(upstream).pipe(socket);
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { for (const socket of sockets) socket.destroy(); server.close(); });
  return server.address().port;
}

test("registration survives a slow connection but still gives up on a dead one",
  { skip: !pgBin && "requires local PostgreSQL", timeout: 40_000 }, async (t) => {
    const { target } = await officialDatabase(t, pgBin);
    const open = async (delay) => {
      const db = registrationDatabase({ ...target, user: "rio_official_photo_writer", port: await slowTunnel(t, target.port, delay) });
      t.after(() => db.$disconnect());
      return db;
    };
    const [query, transaction, dead] = await Promise.all([open(3000), open(3000), open(20_000)]);
    const started = Date.now();
    await Promise.all([
      query.$queryRaw`SELECT 1`,
      transaction.$transaction((tx) => tx.$queryRaw`SELECT 1`),
      assert.rejects(dead.$queryRaw`SELECT 1`).then(() => {
        const waited = Date.now() - started;
        assert.ok(waited >= 4500 && waited < 7000, `gave up after ${waited} ms`);
      }),
    ]);
  });

test("the gateway waits for a slow registration service and refuses a stuck one", { timeout: 20_000 }, async (t) => {
  const gateway = async (delay) => {
    const token = randomBytes(32).toString("hex");
    const { app } = createPrivateWebsiteAdapterApp({
      upstreamBaseUrl: "http://127.0.0.1:4001", upstreamOrigin: "http://127.0.0.1:3100", operatorToken: randomBytes(32).toString("base64url"),
      indianMobiles: true, clientWorkflow: true, participantWorkflow: true,
      hosted: { token, siteOrigin: "https://registration.example.com", gatewayOrigin: "https://uploads.example.com", official: true },
    }, async (_url, { signal }) => {
      await new Promise((resolve, reject) => { setTimeout(resolve, delay).unref(); signal.addEventListener("abort", () => reject(signal.reason)); });
      return Response.json({ official: true });
    });
    const server = app.listen(0, "127.0.0.1");
    t.after(() => { server.closeAllConnections(); server.close(); });
    await once(server, "listening");
    return (await fetch(`http://127.0.0.1:${server.address().port}/api/private-test/status`, {
      headers: { Authorization: `Bearer ${token}`, Origin: "https://registration.example.com" } })).status;
  };
  assert.deepEqual(await Promise.all([gateway(5500), gateway(15_000)]), [200, 503]);
});
