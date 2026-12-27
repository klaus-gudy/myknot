"use server";

import { requireContributorEditor, revalidateContributorPages } from "@/lib/action-context";
import { collectorOfNew, visibleContributors } from "@/lib/contributor-access";
import { planImport, readImport, type PlannedRow } from "@/lib/contributor-import";
import { prisma } from "@/lib/prisma";

export type ImportPreview = { rows: PlannedRow[]; ignored: string[] } | { error: string };
export type ImportResult = { added: number; left: number } | { error: string };

/** What the browser sent, read again on the server each time: a preview it sends back can't be trusted. */
async function readList(slug: string, text: unknown) {
  const access = await requireContributorEditor(slug);
  if (typeof text !== "string") throw new Error("Invalid list");
  // Whoever may change contributors may see those same ones, and maybe more.
  return { ...access, visible: visibleContributors(access.me) ?? access.scope, list: readImport(text) };
}

/** Shows what importing the list would do. Saves nothing. */
export async function previewImport(slug: string, text: string): Promise<ImportPreview> {
  const { event, visible, list } = await readList(slug, text);
  if ("error" in list) return list;
  const { planned } = await planImport(prisma, event.id, visible, list.rows);
  return { rows: planned, ignored: list.ignored };
}

/**
 * Adds the people in the list who can be added, and leaves out the rest. They
 * become the member's own people. `left` counts the rows left out.
 */
export async function importContributors(slug: string, text: string): Promise<ImportResult> {
  const { session, event, me, visible, list } = await readList(slug, text);
  if ("error" in list) return list;

  const added = await prisma.$transaction(async (tx) => {
    // One import at a time per event, so clicking twice adds nobody twice.
    await tx.$queryRaw`SELECT 1 FROM "Event" WHERE "id" = ${event.id} FOR NO KEY UPDATE`;
    const { add } = await planImport(tx, event.id, visible, list.rows);
    const { count } = await tx.contributor.createMany({
      data: add.map((person) => ({
        ...person,
        eventId: event.id,
        createdById: session.userId,
        collectorId: collectorOfNew(me),
      })),
      // Someone may add the same phone by hand at this moment.
      skipDuplicates: true,
    });
    return count;
  });

  revalidateContributorPages(slug);
  return { added, left: list.rows.length - added };
}
