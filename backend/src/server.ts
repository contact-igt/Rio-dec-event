import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { createApp } from "./app.js";
import { PrismaClient } from "./generated/prisma/client.js";
import { localRegistrationConnectionString } from "./local-registration-db.js";
import { registrationRouter } from "./registration.js";

const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);

function start() {
  const port = Number(process.env.PORT ?? 4000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("Invalid port");
  }

  const production = process.env.NODE_ENV === "production";
  const configuredOrigin = process.env.FRONTEND_ORIGIN?.trim() || (production ? undefined : "http://localhost:3000");
  const frontendOrigin = configuredOrigin ? new URL(configuredOrigin) : undefined;

  if (frontendOrigin && (!["http:", "https:"].includes(frontendOrigin.protocol)
    || (production && frontendOrigin.protocol !== "https:")
    || frontendOrigin.origin !== configuredOrigin)) {
    throw new Error("Invalid frontend origin");
  }

  const connectionString = process.env.DATABASE_URL?.trim();
  const registrationEnabled = process.env.NODE_ENV === "development" &&
    process.env.ENABLE_LOCAL_REGISTRATION === "true";
  if (registrationEnabled &&
      (!frontendOrigin || frontendOrigin.protocol !== "http:" || !loopbackHosts.has(frontendOrigin.hostname))) {
    throw new Error("Invalid local registration configuration");
  }
  const databaseUrl = registrationEnabled && connectionString
    ? localRegistrationConnectionString(connectionString)
    : connectionString;
  const prisma = databaseUrl ? new PrismaClient({
    adapter: new PrismaPg({ connectionString: databaseUrl, connectionTimeoutMillis: 2000, query_timeout: 2000, max: 2 }),
  }) : undefined;

  const app = createApp(frontendOrigin?.origin, prisma ? async () => {
    await prisma.$queryRaw`SELECT 1`;
  } : undefined, registrationEnabled && frontendOrigin ? registrationRouter(frontendOrigin.origin, prisma?.participant) : undefined);

  const server = app.listen(port, "127.0.0.1", () => {
    console.log(`RIO API listening at http://127.0.0.1:${port}`);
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
