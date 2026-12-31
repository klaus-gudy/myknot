"use server";

import { revalidatePath } from "next/cache";
import { contributionsChanged, requireId, requirePermission } from "@/lib/action-context";
import { Prisma } from "@/lib/generated/prisma/client";
import { record } from "@/lib/history";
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
  revalidatePath(`/e/${slug}/groups`);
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
