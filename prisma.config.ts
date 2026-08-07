import "dotenv/config";
import { defineConfig, env } from "prisma/config";

// Prisma 7 config. Two things moved here from where older tutorials put them:
//   1. The datasource URL (was `datasource.url` in schema.prisma)
//   2. The seed command (was the `prisma.seed` key in package.json)
//
// The CLI uses the DIRECT connection — pgbouncer can't run migrations. The
// application runtime uses the pooled URL via the driver adapter in
// src/lib/prisma.ts.
export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: {
    url: env("DIRECT_URL"),
  },
  migrations: {
    seed: "tsx prisma/seed.ts",
  },
});
