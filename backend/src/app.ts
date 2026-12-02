import cors from "cors";
import express from "express";
import { registrationRouter } from "./registration.js";

type DatabaseCheck = () => Promise<void>;

export function createApp(
  frontendOrigin: string | undefined,
  checkDatabase?: DatabaseCheck,
  registration?: ReturnType<typeof registrationRouter>,
) {
  const app = express();
  app.disable("x-powered-by");
  app.disable("etag");

  if (frontendOrigin) {
    app.use(cors({ origin: frontendOrigin, methods: registration ? ["GET", "POST"] : ["GET"] }));
  }

  if (registration) app.use("/api/registrations", registration);

  app.get("/api/health", (_request, response) => {
    response.set("Cache-Control", "no-store").json({ status: "ok" });
  });

  app.get("/api/ready", async (_request, response) => {
    response.set("Cache-Control", "no-store");

    try {
      if (checkDatabase) {
        await checkDatabase();
        response.json({ status: "ready" });
        return;
      }
    } catch {
      // Return the same response for all database failures to protect connection details.
    }

    response.status(503).json({ status: "unavailable" });
  });

  return app;
}
