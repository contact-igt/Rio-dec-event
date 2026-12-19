import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { createApp } from "./app.js";
import { resolveBackendConfiguration } from "./backend-config.js";
import { PrismaClient } from "./generated/prisma/client.js";
import { registrationRouter } from "./registration.js";

function start() {
  const { port, database, frontendOrigin, registrationEnabled } = resolveBackendConfiguration();
  const prisma = database ? new PrismaClient({
    adapter: new PrismaPg({ ...database, connectionTimeoutMillis: 2000, query_timeout: 2000, max: 2 }),
  }) : undefined;

  const app = createApp(frontendOrigin, prisma ? async () => {
    await prisma.$queryRaw`SELECT 1`;
  } : undefined, registrationEnabled && frontendOrigin ? registrationRouter(frontendOrigin, prisma?.participant) : undefined);

  const host = process.env.HOST || "127.0.0.1";

  const server = app.listen(port, host, () => {
    console.log(`RIO API listening at http://${host}:${port}`);
  });

  server.on("error", () => {
    console.error("RIO API could not listen on the configured port.");
    process.exitCode = 1;
  });

  const shutdown = () => {
    server.close(() => {
      void prisma?.$disconnect().catch(() => {
        process.exitCode = 1;
      });
    });
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

try {
  start();
} catch {
  console.error("RIO API configuration is invalid.");
  process.exitCode = 1;
}
