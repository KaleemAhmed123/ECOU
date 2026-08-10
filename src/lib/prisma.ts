import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

// Prisma 7 connects through a driver adapter rather than a URL in the schema.
// The app runs on DATABASE_URL (Supabase's pooler); schema pushes use DIRECT_URL
// via prisma.config.ts, because the pooler cannot run DDL.

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createPrismaClient() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is not set. Copy .env.example to .env and fill in your Supabase connection strings.",
    );
  }
  // On Vercel each serverless instance opens its own pg pool, and a traffic
  // burst can cold-start many instances at once. The pg adapter ignores the
  // URL's `connection_limit` param — that is a Prisma-engine setting, not a
  // node-postgres one — so the pool is bounded here instead. One connection per
  // instance is the standard setting against a pooler; it is what stops a burst
  // from exhausting Supabase's pooler the way session mode did.
  const max = process.env.VERCEL ? 1 : undefined;
  return new PrismaClient({ adapter: new PrismaPg({ connectionString, max }) });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

// Next.js hot-reloads modules in dev; without this every reload opens a new pool.
if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
