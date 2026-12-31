"use server";

import { contributionsChanged, requirePermission } from "@/lib/action-context";
import { editablePeople, visiblePeople } from "@/lib/contributor-access";
import { planImport, readImport, type PlannedRow } from "@/lib/contributor-import";
import { record } from "@/lib/history";
import { markCompletingPayments } from "@/lib/pledge-completion";
import { prisma } from "@/lib/prisma";

export type ImportPreview = { rows: PlannedRow[]; ignored: string[] } | { error: string };
export type ImportResult = { added: number; filled: number; left: number } | { error: string };

/** What the browser sent, read again on the server each time: a preview it sends back can't be trusted. */
async function readList(slug: string, text: unknown) {
  const access = await requirePermission(slug, "import_people", "import people");
  if (typeof text !== "string") throw new Error("Invalid list");
  const scopes = { visible: visiblePeople(access.me), editable: editablePeople(access.me) };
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
 * left out. An import that changed something is kept on the Imports page.
 */
export async function importContributors(slug: string, text: string): Promise<ImportResult> {
  const { session, event, scopes, list } = await readList(slug, text);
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
        collectorId: session.userId,
      })),
      // Someone may add the same phone by hand at this moment.
      skipDuplicates: true,
    });
    // The pledge is checked again: someone may just have sent theirs through a link.
    const pledged = await tx.$queryRaw<{ id: string; name: string; pledgeAmount: number }[]>`
      UPDATE "Contributor" AS c SET "pledgeAmount" = list."amount", "updatedAt" = now()
      FROM unnest(${fill.map((f) => f.phone)}::text[], ${fill.map((f) => f.pledgeAmount)}::int[]) AS list("phone", "amount")
      WHERE c."eventId" = ${event.id} AND c."phone" = list."phone" AND c."pledgeAmount" = 0
      RETURNING c."id", c."name", c."pledgeAmount"`;
    // They may have paid already.
    if (pledged.length > 0) await markCompletingPayments(tx, event.id, pledged.map((c) => c.id));
    const result = { added: count, filled: pledged.length };
    if (result.added + result.filled > 0) {
      const left = list.rows.length - result.added - result.filled;
      await tx.import.create({ data: { eventId: event.id, importedById: session.userId, ...result, left } });
      await record(
        tx,
        {
          eventId: event.id,
          actorId: session.userId,
          kind: "people_imported",
          changes: [{ what: "Added", after: `${count}` }, { what: "Pledges filled in", after: `${pledged.length}` }],
        },
        ...pledged.map((person) => ({
          eventId: event.id,
          actorId: session.userId,
          kind: "pledge_changed" as const,
          subject: person.name,
          contributorId: person.id,
          changes: [{ what: "Pledge", before: 0, after: person.pledgeAmount }],
        })),
      );
    }
    return result;
  });

  contributionsChanged(event.id);
  return { added, filled, left: list.rows.length - added - filled };
}
