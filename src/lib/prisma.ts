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
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

// Next.js hot-reloads modules in dev; without this every reload opens a new pool.
if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
