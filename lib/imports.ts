import { memberName } from "@/lib/collectors";
import { prisma } from "@/lib/prisma";

const SHOWN = 100;

/**
 * The event's imports, latest first: everyone's, or only those one member made.
 * Get `importedById` from `requireImportView`. `total` counts those left out too.
 */
export async function listImports(eventId: string, importedById: string | undefined) {
  const where = { eventId, importedById };
  const [imports, total] = await Promise.all([
    prisma.import.findMany({
      where,
      select: {
        id: true,
        added: true,
        filled: true,
        updated: true,
        left: true,
        createdAt: true,
        importedBy: { select: { name: true, phone: true } },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: SHOWN,
    }),
    prisma.import.count({ where }),
  ]);
  return {
    total,
    imports: imports.map(({ importedBy, ...i }) => ({ ...i, by: importedBy ? memberName(importedBy) : "—" })),
  };
}
