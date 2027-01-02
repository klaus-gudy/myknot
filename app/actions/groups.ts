"use server";

import { revalidatePath } from "next/cache";
import { contributionsChanged, requireId, requireIds, requirePeople, requirePermission } from "@/lib/action-context";
import { contributorsIn, covers, editablePeople, listOf } from "@/lib/contributor-access";
import { contributorMatching } from "@/lib/contributors";
import { Prisma } from "@/lib/generated/prisma/client";
import { record } from "@/lib/history";
import { cleanSearch } from "@/lib/list-params";
import { pledgeChanged } from "@/lib/messages/occasions";
import { AMOUNT_ERROR, parseAmount } from "@/lib/money";
import { reasonError, sumPaid } from "@/lib/payments";
import { formatPhone } from "@/lib/phone";
import { markCompletingPayments } from "@/lib/pledge-completion";
import { prisma } from "@/lib/prisma";

const MAX_NAME = 60;
const TAKEN = "There is already a group with this name.";

export type GroupFormState = { status: "error"; name: string; error: string } | { status: "saved" } | undefined;

const requireManager = (slug: string) => requirePermission(slug, "manage_groups", "manage groups");
const isTaken = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

async function readName(eventId: string, formData: FormData, id?: string) {
  const name = String(formData.get("name") ?? "").trim().replace(/\s+/g, " ");
  if (!name || name.length > MAX_NAME) return { name, error: `Enter a name of up to ${MAX_NAME} characters.` };
  // "family" and "Family" would be two groups to the database.
  const same = await prisma.group.count({
    where: { eventId, id: { not: id }, name: { equals: name.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" } },
  });
  return same > 0 ? { name, error: TAKEN } : { name };
}

function groupsChanged(slug: string, eventId: string) {
  contributionsChanged(eventId);
  revalidatePath(`/e/${slug}/groups`, "layout");
}

export async function createGroup(slug: string, _state: GroupFormState, formData: FormData): Promise<GroupFormState> {
  const { session, event } = await requireManager(slug);
  const { name, error } = await readName(event.id, formData);
  if (error) return { status: "error", name, error };
  try {
    await prisma.$transaction(async (tx) => {
      await tx.group.create({ data: { eventId: event.id, name } });
      await record(tx, { eventId: event.id, actorId: session.userId, kind: "group_added", subject: name });
    });
  } catch (failure) {
    if (!isTaken(failure)) throw failure;
    return { status: "error", name, error: TAKEN };
  }
  groupsChanged(slug, event.id);
  return { status: "saved" };
}

/** Family, Friends and Colleagues, to start from. Those already there stay as they are. */
export async function addUsualGroups(slug: string) {
  const { session, event } = await requireManager(slug);
  const there = await prisma.group.findMany({ where: { eventId: event.id }, select: { name: true } });
  const names = ["Family", "Friends", "Colleagues"].filter(
    (name) => !there.some((group) => group.name.toLowerCase() === name.toLowerCase()),
  );
  await prisma.$transaction(async (tx) => {
    const added = await tx.group.createManyAndReturn({
      data: names.map((name) => ({ eventId: event.id, name })),
      skipDuplicates: true,
    });
    await record(
      tx,
      ...added.map(({ name }) => ({ eventId: event.id, actorId: session.userId, kind: "group_added" as const, subject: name })),
    );
  });
  groupsChanged(slug, event.id);
}

export async function renameGroup(
  slug: string,
  groupId: string,
  _state: GroupFormState,
  formData: FormData,
): Promise<GroupFormState> {
  const { session, event } = await requireManager(slug);
  const where = { id: requireId(groupId, "group"), eventId: event.id };
  const { name, error } = await readName(event.id, formData, where.id);
  if (error) return { status: "error", name, error };
  try {
    const renamed = await prisma.$transaction(async (tx) => {
      const before = await tx.group.findFirst({ where });
      const { count } = await tx.group.updateMany({ where, data: { name } });
      if (!before || count === 0) return false;
      if (before.name !== name) {
        const changes = [{ what: "Name", before: before.name, after: name }];
        await record(tx, { eventId: event.id, actorId: session.userId, kind: "group_renamed", subject: name, changes });
      }
      return true;
    });
    if (!renamed) return { status: "error", name, error: "This group is gone. Someone may have deleted it." };
  } catch (failure) {
    if (!isTaken(failure)) throw failure;
    return { status: "error", name, error: TAKEN };
  }
  groupsChanged(slug, event.id);
  return { status: "saved" };
}

/** Its people stay, without a group. */
export async function deleteGroup(slug: string, groupId: string) {
  const { session, event } = await requireManager(slug);
  const where = { id: requireId(groupId, "group"), eventId: event.id };
  await prisma.$transaction(async (tx) => {
    const group = await tx.group.findFirst({ where });
    const { count } = await tx.group.deleteMany({ where });
    if (!group || count === 0) return;
    await record(tx, { eventId: event.id, actorId: session.userId, kind: "group_deleted", subject: group.name });
  });
  groupsChanged(slug, event.id);
}

const SHOWN_PEOPLE = 20;

/** People who can still be put in the group: those the member may edit. */
export async function searchForGroup(slug: string, groupId: string, search: string) {
  const { event, people } = await requirePeople(slug, editablePeople, "change people");
  const id = requireId(groupId, "group");
  if (typeof search !== "string") throw new Error("Invalid search");
  const found = await prisma.contributor.findMany({
    where: {
      AND: [
        contributorsIn(event.id, people),
        contributorMatching(cleanSearch(search)),
        { inactiveAt: null, OR: [{ groupId: null }, { groupId: { not: id } }] },
      ],
    },
    select: { id: true, name: true, phone: true, group: { select: { name: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: SHOWN_PEOPLE,
  });
  return found.map(({ phone, group, ...person }) => ({ ...person, phone: phone && formatPhone(phone), group: group?.name ?? null }));
}

/** Puts people in a group, or with null in none. Those the member may not edit are left as they are. */
export async function putInGroup(slug: string, groupId: string | null, contributorIds: string[]) {
  const { session, event, people } = await requirePeople(slug, editablePeople, "change people");
  const id = groupId === null ? null : requireId(groupId, "group");
  const ids = requireIds(contributorIds, "contributor");
  await prisma.$transaction(async (tx) => {
    const group = id && (await tx.group.findFirst({ where: { id, eventId: event.id } }));
    if (id && !group) return;
    const where = { AND: [contributorsIn(event.id, people), { id: { in: ids } }] };
    const moving = await tx.contributor.findMany({ where, select: { id: true, name: true, group: { select: { id: true, name: true } } } });
    const changing = moving.filter((person) => (person.group?.id ?? null) !== id);
    await tx.contributor.updateMany({
      where: { eventId: event.id, id: { in: changing.map((person) => person.id) } },
      data: { groupId: id },
    });
    await record(
      tx,
      ...changing.map((person) => ({
        eventId: event.id,
        actorId: session.userId,
        kind: "person_edited" as const,
        subject: person.name,
        contributorId: person.id,
        changes: [{ what: "Group", before: person.group?.name, after: group ? group.name : null }],
      })),
    );
  });
  groupsChanged(slug, event.id);
}

export type GroupPledgeState =
  | { status: "error"; values: Record<string, string>; totalError?: string; reasonError?: string; formError?: string }
  | { status: "saved" }
  | undefined;

/**
 * Sets what a group pledges together. The form has a `total`, who answers for it
 * (`responsible`), and the part of each of the others as `part:<id>`. Whoever
 * answers for it gets the rest, so the parts always add up to the total.
 */
export async function setGroupPledge(
  slug: string,
  groupId: string,
  _state: GroupPledgeState,
  formData: FormData,
): Promise<GroupPledgeState> {
  const { session, event, me } = await requireManager(slug);
  const id = requireId(groupId, "group");
  const values = Object.fromEntries([...formData].map(([name, value]) => [name, String(value).trim()]));
  type Errors = { totalError?: string; reasonError?: string; formError?: string };
  const failed = (errors: Errors) => ({ status: "error" as const, values, ...errors });

  const total = parseAmount(values.total ?? "");
  if (!total) return failed({ totalError: AMOUNT_ERROR });
  const responsibleId = requireId(values.responsible, "contributor");
  const editable = editablePeople(me);

  const done = await prisma.$transaction(async (tx) => {
    // Nobody's pledge or group changes while the parts are added up.
    await tx.$queryRaw`SELECT 1 FROM "Contributor" WHERE "eventId" = ${event.id} AND "groupId" = ${id} ORDER BY "id" FOR UPDATE`;
    const group = await tx.group.findFirst({
      where: { id, eventId: event.id },
      include: { people: { include: { payments: { select: { amount: true, voidedAt: true } } } } },
    });
    if (!group) return failed({ formError: "This group is gone. Someone may have deleted it." });
    const responsible = group.people.find((person) => person.id === responsibleId);
    if (!responsible) return failed({ formError: "Choose someone in the group who answers for the pledge." });

    const parts = new Map<string, number>();
    for (const person of group.people) {
      if (person.id === responsibleId) continue;
      const typed = values[`part:${person.id}`];
      // Someone who joined the group while the form was open keeps their pledge.
      const part = typed === undefined ? person.pledgeAmount : typed === "" ? 0 : parseAmount(typed);
      if (part === null) return failed({ formError: `The part of ${person.name} is not right. ${AMOUNT_ERROR}` });
      parts.set(person.id, part);
    }
    const rest = total - [...parts.values()].reduce((sum, part) => sum + part, 0);
    if (rest < 0) return failed({ totalError: "The parts are more than this together." });
    parts.set(responsibleId, rest);

    const changing = group.people.filter((person) => parts.get(person.id) !== person.pledgeAmount);
    const paidBy = (person: (typeof changing)[number]) => sumPaid(person.payments);
    const locked = changing.find((person) => !covers(editable[listOf({ ...person, paid: paidBy(person) })], person));
    if (locked) return failed({ formError: `You can't change the pledge of ${locked.name}.` });
    const lost = changing.find((person) => !person.phone && parts.get(person.id) === 0 && paidBy(person) === 0);
    if (lost) return failed({ formError: `${lost.name} has no phone number, so they need a part.` });
    const wrongReason = changing.some((person) => person.pledgeAmount > 0) ? reasonError(values.reason ?? "") : undefined;
    if (wrongReason) return failed({ reasonError: wrongReason });

    const about = { eventId: event.id, actorId: session.userId };
    for (const person of changing) {
      const after = parts.get(person.id)!;
      await tx.contributor.update({ where: { id: person.id, eventId: event.id }, data: { pledgeAmount: after } });
      await record(tx, {
        ...about,
        kind: "pledge_changed",
        subject: person.name,
        contributorId: person.id,
        changes: [{ what: "Pledge", before: person.pledgeAmount, after }],
        reason: person.pledgeAmount > 0 ? values.reason : null,
      });
    }
    await tx.group.update({ where: { id, eventId: event.id }, data: { responsibleId } });
    await markCompletingPayments(tx, event.id, changing.map((person) => person.id));
    const before = group.people.reduce((sum, person) => sum + person.pledgeAmount, 0);
    await record(tx, {
      ...about,
      kind: "group_pledge",
      subject: group.name,
      changes: [
        ...(before !== total ? [{ what: "Pledge", before, after: total }] : []),
        { what: "Answers for it", after: responsible.name },
      ],
    });
    return changing.map((person) => ({ id: person.id, before: person.pledgeAmount, after: parts.get(person.id)! }));
  });
  if ("status" in done) return done;

  groupsChanged(slug, event.id);
  for (const person of done) await pledgeChanged(event.id, person.id, person.before, person.after);
  return { status: "saved" };
}
