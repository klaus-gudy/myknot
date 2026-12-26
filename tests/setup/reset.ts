import { afterAll, beforeEach } from "vitest";
import { prisma } from "@/lib/prisma";
import { assertTestDatabase } from "./database-url";

/** Empties every table except the migration history. */
async function resetDatabase() {
  // Checked again here, on the URL lib/prisma.ts really connects with.
  assertTestDatabase(process.env.DATABASE_URL ?? "");

  const tables = await prisma.$queryRaw<{ name: string }[]>`
    SELECT quote_ident(tablename) AS name FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => t.name).join(", ")} CASCADE`);
}

beforeEach(resetDatabase);
afterAll(() => prisma.$disconnect());
