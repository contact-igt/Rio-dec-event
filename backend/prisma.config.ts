import "dotenv/config";
import { defineConfig } from "prisma/config";

const migrationUrl = process.env.MIGRATION_DATABASE_URL?.trim();

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: migrationUrl ? { url: migrationUrl } : undefined,
});
