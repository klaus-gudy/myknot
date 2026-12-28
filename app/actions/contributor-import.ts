"use server";

import { contributionsChanged, requireContributorEditor } from "@/lib/action-context";
import { collectorOfNew, visibleContributors } from "@/lib/contributor-access";
import { planImport, readImport, type PlannedRow } from "@/lib/contributor-import";
import { markCompletingPayments } from "@/lib/pledge-completion";
import { prisma } from "@/lib/prisma";

export type ImportPreview = { rows: PlannedRow[]; ignored: string[] } | { error: string };
export type ImportResult = { added: number; filled: number; left: number } | { error: string };

/** What the browser sent, read again on the server each time: a preview it sends back can't be trusted. */
async function readList(slug: string, text: unknown) {
  const access = await requireContributorEditor(slug);
  if (typeof text !== "string") throw new Error("Invalid list");
  // Whoever may change contributors may see those same ones, and maybe more.
  const scopes = { visible: visibleContributors(access.me) ?? access.scope, editable: access.scope };
  return { ...access, scopes, list: readImport(text) };
}

/** Shows what importing the list would do. Saves nothing. */
export async function previewImport(slug: string, text: string): Promise<ImportPreview> {
  const { event, scopes, list } = await readList(slug, text);
  if ("error" in list) return list;
  const { planned } = await planImport(prisma, event.id, scopes, list.rows);
  return { rows: planned, ignored: list.ignored };
}

/**
 * Adds the people in the list who can be added, as the member's own people, and
 * fills in the pledge of those already there without one. `left` counts the rows
 * left out.
 */
export async function importContributors(slug: string, text: string): Promise<ImportResult> {
  const { session, event, me, scopes, list } = await readList(slug, text);
  if ("error" in list) return list;

  const { added, filled } = await prisma.$transaction(async (tx) => {
    // One import at a time per event, so clicking twice adds nobody twice.
    await tx.$queryRaw`SELECT 1 FROM "Event" WHERE "id" = ${event.id} FOR NO KEY UPDATE`;
    const { add, fill } = await planImport(tx, event.id, scopes, list.rows);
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
    // The pledge is checked again: someone may just have sent theirs through a link.
    const pledged = await tx.$queryRaw<{ id: string }[]>`
      UPDATE "Contributor" AS c SET "pledgeAmount" = list."amount", "updatedAt" = now()
      FROM unnest(${fill.map((f) => f.phone)}::text[], ${fill.map((f) => f.pledgeAmount)}::int[]) AS list("phone", "amount")
      WHERE c."eventId" = ${event.id} AND c."phone" = list."phone" AND c."pledgeAmount" = 0
      RETURNING c."id"`;
    // They may have paid already.
    if (pledged.length > 0) await markCompletingPayments(tx, event.id, pledged.map((c) => c.id));
    return { added: count, filled: pledged.length };
  });

  contributionsChanged(event.id);
  return { added, filled, left: list.rows.length - added - filled };
}
