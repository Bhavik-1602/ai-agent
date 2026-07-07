/**
 * lib/prisma.ts
 *
 * Why this file exists:
 *   In development, Next.js hot-reloads server code on every file save.
 *   Without a singleton, each reload would create a brand-new PrismaClient,
 *   exhausting the PostgreSQL connection pool within minutes.
 *
 *   We store a single PrismaClient on the global object in development so
 *   it survives module re-evaluations. In production, modules are evaluated
 *   once, so we simply export a fresh instance.
 *
 * How it works:
 *   - Prisma 7 requires a driver adapter. We use PrismaPg (built on node-postgres).
 *   - `Pool` manages a pool of PostgreSQL connections for runtime queries.
 *   - `DIRECT_URL` is preferred (bypasses PgBouncer) for maximum compatibility.
 *   - `DATABASE_URL` (pooled) is used as fallback if DIRECT_URL is not set.
 */

import { PrismaClient } from '@/lib/generated/prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';

const connectionString = process.env.DIRECT_URL || process.env.DATABASE_URL || '';

function createPrismaClient() {
  const pool = new Pool({ connectionString });
  const adapter = new PrismaPg(pool);
  return new PrismaClient({ adapter });
}

// PrismaClient is attached to the `global` object in development to prevent
// exhausting the database connection limit.
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}
