"use server";

import { contributionsChanged, requirePermission } from "@/lib/action-context";
import { editablePeople, visiblePeople } from "@/lib/contributor-access";
import { CHOICES, MAX_ROWS, planImport, readImport, readLayout, type Choice, type Layout, type PlannedRow } from "@/lib/contributor-import";
import { differences, record, type Entry } from "@/lib/history";
import { markCompletingPayments } from "@/lib/pledge-completion";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

type Columns = { layout: Layout; labels: string[] };
export type ImportPreview = ({ rows: PlannedRow[]; ignored: string[] } & Columns) | ({ error: string } & Partial<Columns>);
export type ImportResult = { added: number; filled: number; updated: number; left: number } | { error: string };
/** What someone chose in the preview: where the columns are, and what happens with duplicates, by row. */
export type ImportChoices = { layout?: Layout; rows?: Record<number, Choice> };

/** Why a pledge changed, in the history. */
const REASON = "Imported list";

function readChoices(rows: unknown): Map<number, Choice> {
  const entries = Object.entries(typeof rows === "object" && rows !== null ? rows : {});
  if (entries.length > MAX_ROWS) throw new Error("Invalid choices");
  return new Map(entries.flatMap(([row, choice]) => (CHOICES.includes(choice) ? [[Number(row), choice as Choice]] : [])));
}

/** What the browser sent, read again on the server each time: a preview it sends back can't be trusted. */
async function readList(slug: string, text: unknown, chosen: ImportChoices | undefined) {
  const access = await requirePermission(slug, "import_people", "import people");
  if (typeof text !== "string") throw new Error("Invalid list");
  const scopes = { visible: visiblePeople(access.me), editable: editablePeople(access.me), addsGroups: can(access.me, "manage_groups") };
  return { ...access, scopes, choices: readChoices(chosen?.rows), list: readImport(text, readLayout(chosen?.layout)) };
}

/** Shows what importing the list would do. Saves nothing. */
export async function previewImport(slug: string, text: string, chosen?: ImportChoices): Promise<ImportPreview> {
  const { event, scopes, choices, list } = await readList(slug, text, chosen);
  if ("error" in list) return list;
  const { planned } = await planImport(prisma, event.id, scopes, list.rows, choices);
  return { rows: planned, ignored: list.ignored, layout: list.layout, labels: list.labels };
}

/**
 * Adds the people in the list who can be added, as the member's own people, and
 * changes those already there as chosen. `left` counts the rows left out. An
 * import that changed something is kept on the Imports page.
 */
export async function importContributors(slug: string, text: string, chosen?: ImportChoices): Promise<ImportResult> {
  const { session, event, scopes, choices, list } = await readList(slug, text, chosen);
  if ("error" in list) return { error: list.error };

  const result = await prisma.$transaction(async (tx) => {
    // One import at a time per event, so clicking twice adds nobody twice.
    await tx.$queryRaw`SELECT 1 FROM "Event" WHERE "id" = ${event.id} FOR NO KEY UPDATE`;
    const { add, updates } = await planImport(tx, event.id, scopes, list.rows, choices);
    const by = { eventId: event.id, actorId: session.userId };

    const wanted = [...new Set([...add, ...updates].flatMap(({ group }) => (group ? [group] : [])))];
    const made = scopes.addsGroups
      ? await tx.group.createManyAndReturn({ data: wanted.map((name) => ({ eventId: event.id, name })), skipDuplicates: true })
      : [];
    const groups = await tx.group.findMany({ where: { eventId: event.id, name: { in: wanted } } });
    const groupIds = new Map(groups.map(({ id, name }) => [name, id]));

    const { count: added } = await tx.contributor.createMany({
      data: add.map(({ group, ...person }) => ({
        ...person,
        groupId: groupIds.get(group),
        eventId: event.id,
        createdById: session.userId,
        collectorId: session.userId,
      })),
      // Someone may add the same phone by hand at this moment.
      skipDuplicates: true,
    });
    // The pledge is checked again: someone may just have sent theirs through a link.
    const changed = await tx.$queryRaw<{ id: string }[]>`
      UPDATE "Contributor" AS c SET
        "name" = COALESCE(list."name", c."name"),
        "phone" = COALESCE(c."phone", list."phone"),
        "email" = COALESCE(c."email", list."email"),
        "pledgeAmount" = COALESCE(list."amount", c."pledgeAmount"),
        "groupId" = COALESCE(list."group", c."groupId"),
        "updatedAt" = now()
      FROM unnest(
        ${updates.map((u) => u.id)}::text[],
        ${updates.map((u) => u.name ?? null)}::text[],
        ${updates.map((u) => u.phone ?? null)}::text[],
        ${updates.map((u) => u.email ?? null)}::text[],
        ${updates.map((u) => u.pledgeAmount ?? null)}::int[],
        ${updates.map((u) => (u.group && groupIds.get(u.group)) ?? null)}::text[],
        ${updates.map((u) => u.pledgeBefore)}::int[]
      ) AS list("id", "name", "phone", "email", "amount", "group", "before")
      WHERE c."eventId" = ${event.id} AND c."id" = list."id" AND c."pledgeAmount" = list."before"
      RETURNING c."id"`;
    const done = updates.filter((u) => changed.some(({ id }) => id === u.id));
    const pledged = done.filter((u) => u.pledgeAmount !== undefined);
    // They may have paid already.
    if (pledged.length > 0) await markCompletingPayments(tx, event.id, pledged.map((u) => u.id));

    // Those who only got the pledge they lacked, apart from those who changed otherwise.
    const filled = done.filter((u) => u.pledgeBefore === 0 && u.pledgeAmount && !u.name && !u.phone && !u.email && !u.group).length;
    const counts = { added, filled, updated: done.length - filled };
    const left = list.rows.length - added - done.length;
    if (added + done.length > 0) {
      await tx.import.create({ data: { eventId: event.id, importedById: session.userId, ...counts, left } });
      await record(
        tx,
        {
          ...by,
          kind: "people_imported",
          changes: differences([
            { what: "Added", after: `${added}` },
            { what: "Pledges filled in", after: `${filled}` },
            { what: "Updated", after: counts.updated > 0 ? `${counts.updated}` : null },
          ]),
        },
        ...made.map(({ name }): Entry => ({ ...by, kind: "group_added", subject: name })),
        ...done.flatMap((u): Entry[] => {
          const about = { ...by, subject: u.name ?? u.nameBefore, contributorId: u.id };
          const edited = differences([
            ...(u.name ? [{ what: "Name", before: u.nameBefore, after: u.name }] : []),
            ...(u.phone ? [{ what: "Phone number", after: "added" }] : []),
            ...(u.email ? [{ what: "Email address", after: "added" }] : []),
            ...(u.group ? [{ what: "Group", before: u.groupBefore, after: u.group }] : []),
          ]);
          const pledge = [{ what: "Pledge", before: u.pledgeBefore, after: u.pledgeAmount }];
          return [
            ...(edited.length > 0 ? [{ ...about, kind: "person_edited" as const, changes: edited }] : []),
            ...(u.pledgeAmount
              ? [{ ...about, kind: "pledge_changed" as const, changes: pledge, reason: u.pledgeBefore > 0 ? REASON : null }]
              : []),
          ];
        }),
      );
    }
    return { ...counts, left };
  });

  contributionsChanged(event.id);
  return result;
}
