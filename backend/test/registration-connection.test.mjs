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
  const drop = () => { for (const socket of sockets) socket.destroy(); sockets.clear(); };
  t.after(() => { drop(); server.close(); });
  return { port: server.address().port, drop };
}

test("registration survives a slow connection but still gives up on a dead one",
  { skip: !pgBin && "requires local PostgreSQL", timeout: 40_000 }, async (t) => {
    const { target } = await officialDatabase(t, pgBin);
    const open = async (delay) => {
      const db = registrationDatabase({ ...target, user: "rio_official_photo_writer", port: (await slowTunnel(t, target.port, delay)).port });
      t.after(() => db.$disconnect());
      return db;
    };
    const [query, transaction, dead] = await Promise.all([open(2400), open(2400), open(20_000)]);
    const started = Date.now();
    await Promise.all([
      query.$queryRaw`SELECT 1`,
      transaction.$transaction((tx) => tx.$queryRaw`SELECT 1`),
      assert.rejects(dead.$queryRaw`SELECT 1`).then(() => {
        const waited = Date.now() - started;
        assert.ok(waited >= 2800 && waited < 4500, `gave up after ${waited} ms`);
      }),
    ]);
  });

test("checks every 15 seconds reuse one connection, and dropped connections are replaced",
  { skip: !pgBin && "requires local PostgreSQL", timeout: 60_000 }, async (t) => {
    const { target } = await officialDatabase(t, pgBin);
    const tunnel = await slowTunnel(t, target.port, 0);
    const db = registrationDatabase({ ...target, user: "rio_official_photo_writer", port: tunnel.port });
    t.after(() => db.$disconnect());
    const connection = async (client = db) => (await client.$queryRaw`SELECT pg_backend_pid() AS pid`)[0].pid;

    const first = await connection();
    for (let poll = 0; poll < 2; poll += 1) {
      await pause(15_000);
      assert.equal(await connection(), first);
    }

    // Both pooled connections are open and idle when the tunnel drops them.
    await Promise.all([db.$transaction(async (tx) => { await tx.$queryRaw`SELECT pg_sleep(0.3)::text`; }), connection()]);
    tunnel.drop();
    await pause(200);
    const replacement = await connection();
    assert.notEqual(replacement, first);
    assert.equal(await db.$transaction((tx) => connection(tx)), replacement);

    // A connection lost in the middle of a query fails that request only.
    const interrupted = assert.rejects(db.$queryRaw`SELECT pg_sleep(1)::text`);
    await pause(300);
    tunnel.drop();
    await interrupted;
    assert.notEqual(await connection(), replacement);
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
  assert.deepEqual(await Promise.all([gateway(3500), gateway(4700)]), [200, 503]);
});
