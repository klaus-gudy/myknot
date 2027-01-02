"use server";

import { contributionsChanged, requireId, requirePeople, requirePermission } from "@/lib/action-context";
import { listCollectors, memberName } from "@/lib/collectors";
import {
  contributorsIn,
  deletablePeople,
  editablePeople,
  listOf,
  movablePeople,
  onList,
  visiblePeople,
  type PeopleList,
} from "@/lib/contributor-access";
import { UNREACHABLE_ERROR, checkContributor, type ContributorValues } from "@/lib/contributor-input";
import { Prisma } from "@/lib/generated/prisma/client";
import { differences, record } from "@/lib/history";
import { pledgeChanged } from "@/lib/messages/occasions";
import type { Permission } from "@/lib/permissions";
import { changeContributions } from "@/lib/pledge-completion";
import { reasonError } from "@/lib/payments";
import { prisma } from "@/lib/prisma";

export type ContributorFormState =
  | {
      status: "error";
      /** `reason` is why a pledge that was there changes. */
      fieldErrors: Partial<ContributorValues> & { reason?: string };
      formError?: string;
      values: ContributorValues & { reason?: string };
    }
  | { status: "saved"; movedTo?: PeopleList }
  | undefined;

/** Reads and checks the contributor form. */
function readContributorForm(formData: FormData) {
  const values: ContributorValues = {
    name: String(formData.get("name") ?? "").trim(),
    phone: String(formData.get("phone") ?? "").trim(),
    email: String(formData.get("email") ?? "").trim(),
    pledge: String(formData.get("pledge") ?? "").trim(),
  };
  return { values, ...checkContributor(values) };
}

const GROUP_GONE = "This group is gone. Choose another.";

/** The group chosen in the form: null for none, undefined if the form didn't ask. An error if this event has no such group. */
async function readGroup(eventId: string, formData: FormData) {
  const typed = formData.get("group");
  if (typed === null) return { group: undefined };
  if (!typed) return { group: null };
  const group = await prisma.group.findFirst({ where: { id: requireId(typed, "group"), eventId }, select: { id: true, name: true } });
  return group ? { group } : { error: GROUP_GONE };
}

/**
 * Whether saving failed because the event already has this phone. The database
 * decides, so two people saving the same number at once can't both succeed.
 */
function isDuplicatePhone(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

/**
 * What to say when the phone is taken. A person belongs to one member, so it may
 * be someone the member can't see; then say so without telling whose they are.
 */
async function duplicatePhone(eventId: string, me: Parameters<typeof visiblePeople>[0], phone: string | null) {
  const visible = await prisma.contributor.findFirst({
    where: { AND: [contributorsIn(eventId, visiblePeople(me)), { phone }] },
    select: { pledgeAmount: true, payments: { where: { voidedAt: null }, select: { amount: true }, take: 1 } },
  });
  const isGuest = visible && listOf({ pledgeAmount: visible.pledgeAmount, paid: visible.payments.length }) === "guests";
  return {
    phone: isGuest
      ? "Someone with this number is already on the list of guests. Add their pledge there."
      : visible
        ? "A contributor with this number is already on the list."
        : "This number is already in the event, but not with your people. Ask someone who sees everyone's.",
  };
}

/** Adds someone who has pledged. Without a pledge they would be a guest, and not show where they were added. */
export async function createContributor(
  slug: string,
  _state: ContributorFormState,
  formData: FormData,
): Promise<ContributorFormState> {
  return createPerson(slug, "add_contributors", formData, ({ pledgeAmount }) =>
    pledgeAmount > 0 ? null : { pledge: "Enter what they pledged. If they haven't pledged yet, add them to Guests." },
  );
}

/** Adds someone who hasn't pledged yet. Their phone number is what connects them to their pledge later. */
export async function createGuest(
  slug: string,
  _state: ContributorFormState,
  formData: FormData,
): Promise<ContributorFormState> {
  formData.delete("pledge");
  return createPerson(slug, "add_guests", formData, ({ phone }) =>
    phone ? null : { phone: "Enter their phone number. It connects them to their pledge later." },
  );
}

/** Whoever adds someone is their collector, so they always see whom they added. */
async function createPerson(
  slug: string,
  permission: Permission,
  formData: FormData,
  missing: (data: { phone: string | null; pledgeAmount: number }) => Partial<ContributorValues> | null,
): Promise<ContributorFormState> {
  const { session, event, me } = await requirePermission(slug, permission, "add people");

  const { values, fieldErrors, data } = readContributorForm(formData);
  if (!data) return { status: "error", fieldErrors, values };
  const needed = missing(data);
  if (needed) return { status: "error", fieldErrors: needed, values };
  const { group, error: groupError } = await readGroup(event.id, formData);
  if (groupError) return { status: "error", fieldErrors: {}, formError: groupError, values };

  let created: { id: string };
  try {
    created = await prisma.$transaction(async (tx) => {
      const person = await tx.contributor.create({
        data: {
          ...data,
          groupId: group?.id,
          eventId: event.id,
          createdById: session.userId,
          collectorId: session.userId,
        },
      });
      await record(tx, {
        eventId: event.id,
        actorId: session.userId,
        kind: "person_added",
        subject: person.name,
        contributorId: person.id,
        changes: differences([{ what: "Pledge", after: data.pledgeAmount }, { what: "Group", after: group?.name }]),
      });
      return person;
    });
  } catch (error) {
    if (isDuplicatePhone(error)) {
      return { status: "error", fieldErrors: await duplicatePhone(event.id, me, data.phone), values };
    }
    throw error;
  }

  contributionsChanged(event.id);
  await pledgeChanged(event.id, created.id, 0, data.pledgeAmount);
  return { status: "saved" };
}

export async function updateContributor(
  slug: string,
  contributorId: string,
  _state: ContributorFormState,
  formData: FormData,
): Promise<ContributorFormState> {
  const { session, event, me, people } = await requirePeople(slug, editablePeople, "change this person");
  const id = requireId(contributorId, "contributor");

  const reason = String(formData.get("reason") ?? "").trim();
  const { fieldErrors, data, ...typedValues } = readContributorForm(formData);
  const values = { ...typedValues.values, reason };
  if (!data) return { status: "error", fieldErrors, values };

  // Only the form for everything about someone asks for these two.
  const email = formData.has("email") ? data.email : undefined;
  const typed = formData.get("language");
  const language = typed === null ? undefined : typed === "SW" || typed === "EN" ? typed : null;

  const { group, error: groupError } = await readGroup(event.id, formData);
  if (groupError) return { status: "error", fieldErrors: {}, formError: groupError, values };

  const own = { AND: [{ id }, contributorsIn(event.id, people)] };
  // Those already without both stay as they are, but nobody is made unreachable.
  if (!data.phone && data.pledgeAmount === 0) {
    const reachable = await prisma.contributor.count({
      where: {
        ...own,
        OR: [{ phone: { not: null } }, { pledgeAmount: { gt: 0 } }],
        payments: { none: { voidedAt: null } },
      },
    });
    if (reachable > 0) return { status: "error", fieldErrors: { phone: UNREACHABLE_ERROR }, values };
  }

  let movedTo: PeopleList | undefined;
  let pledgedBefore = 0;
  try {
    const done = await prisma.$transaction((tx) =>
      changeContributions(tx, event.id, people, id, async () => {
        const before = await tx.contributor.findUniqueOrThrow({ where: { id }, include: { group: true } });
        pledgedBefore = before.pledgeAmount;
        const newPledge = before.pledgeAmount !== data.pledgeAmount;
        // Only a pledge that was there needs a reason to change.
        const wrongReason = newPledge && pledgedBefore > 0 ? reasonError(reason) : undefined;
        if (wrongReason) return { wrongReason, count: 0 };

        const { count } = await tx.contributor.updateMany({
          where: { id, eventId: event.id },
          data: { ...data, email, language, groupId: group === undefined ? undefined : (group?.id ?? null) },
        });
        const about = { eventId: event.id, actorId: session.userId, subject: data.name, contributorId: id };
        const edited = differences([
          { what: "Name", before: before.name, after: data.name },
          // The numbers themselves are left out, as the history outlives the person.
          ...(before.phone !== data.phone
            ? [{ what: "Phone number", after: !data.phone ? "removed" : before.phone ? "changed" : "added" }]
            : []),
          ...(email !== undefined && before.email !== email
            ? [{ what: "Email address", after: !email ? "removed" : before.email ? "changed" : "added" }]
            : []),
          ...(language !== undefined ? [{ what: "Language", before: before.language, after: language }] : []),
          ...(group !== undefined ? [{ what: "Group", before: before.group?.name, after: group?.name }] : []),
        ]);
        if (edited.length > 0) await record(tx, { ...about, kind: "person_edited", changes: edited });
        if (newPledge) {
          await record(tx, {
            ...about,
            kind: "pledge_changed",
            changes: [{ what: "Pledge", before: pledgedBefore, after: data.pledgeAmount }],
            reason: pledgedBefore > 0 ? reason : null,
          });
        }
        return { wrongReason: undefined, count };
      }),
    );
    movedTo = done?.movedTo;
    if (done?.changed.wrongReason) return { status: "error", fieldErrors: { reason: done.changed.wrongReason }, values };
    if (!done || done.changed.count === 0) {
      return {
        status: "error",
        fieldErrors: {},
        formError: "This contributor is no longer on the list. Someone may have deleted them.",
        values,
      };
    }
  } catch (error) {
    if (isDuplicatePhone(error)) {
      return { status: "error", fieldErrors: await duplicatePhone(event.id, me, data.phone), values };
    }
    throw error;
  }

  contributionsChanged(event.id);
  await pledgeChanged(event.id, id, pledgedBefore, data.pledgeAmount);
  return { status: "saved", movedTo };
}

/**
 * Deletes a contributor, or returns why not. Does nothing if they are already
 * gone, or not among those this member may change. The database refuses anyone with payments, so a payment being saved at
 * the same moment can't be lost.
 */
export async function deleteContributor(
  slug: string,
  contributorId: string,
): Promise<{ error: string } | undefined> {
  const { session, event, people } = await requirePeople(slug, deletablePeople, "delete this person");
  const id = requireId(contributorId, "contributor");
  try {
    await prisma.$transaction(async (tx) => {
      const where = { AND: [{ id }, contributorsIn(event.id, people)] };
      const person = await tx.contributor.findFirst({ where, select: { name: true, pledgeAmount: true } });
      const { count } = await tx.contributor.deleteMany({ where });
      if (!person || count === 0) return;
      await record(tx, {
        eventId: event.id,
        actorId: session.userId,
        kind: "person_deleted",
        subject: person.name,
        changes: differences([{ what: "Pledge", before: person.pledgeAmount }]),
      });
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
      return { error: "They have payments recorded, so they can't be deleted. You can still edit their details." };
    }
    throw error;
  }
  contributionsChanged(event.id);
}

/** Takes someone off the lists and out of messages, or puts them back. What they pledged and paid still counts. */
export async function setInactive(slug: string, contributorId: string, off: boolean) {
  const { session, event, people } = await requirePeople(slug, editablePeople, "change this person");
  const id = requireId(contributorId, "contributor");
  const inactive = off === true;
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.contributor.updateMany({
      where: { AND: [{ id, inactiveAt: inactive ? null : { not: null } }, contributorsIn(event.id, people)] },
      data: { inactiveAt: inactive ? new Date() : null },
    });
    if (count === 0) return;
    const { name } = await tx.contributor.findUniqueOrThrow({ where: { id } });
    const kind = inactive ? "person_off" : "person_on";
    await record(tx, { eventId: event.id, actorId: session.userId, kind, subject: name, contributorId: id });
  });
  contributionsChanged(event.id);
}

/**
 * Makes a contributor another member's person, or nobody's (null), or returns
 * why not. It decides who sees the person, so it has permissions of its own.
 */
export async function moveContributor(
  slug: string,
  contributorId: string,
  collectorId: string | null,
): Promise<{ error: string } | undefined> {
  const { session, event, people } = await requirePeople(slug, movablePeople, "move this person");
  const id = requireId(contributorId, "contributor");
  const to = collectorId === null ? null : requireId(collectorId, "member");

  const found = { AND: [{ id }, contributorsIn(event.id, people)] };
  const gone = { error: "This contributor is no longer on the list. Someone may have deleted them." };
  if ((await prisma.contributor.count({ where: found })) === 0) return gone;
  // The member has to be able to see them where they are now.
  const isGuest = (await prisma.contributor.count({ where: { AND: [found, onList("guests")] } })) > 0;
  const collectors = to ? await listCollectors(event.id, isGuest ? "guests" : "contributors") : [];
  if (to && !collectors.some((member) => member.userId === to)) {
    return { error: "This member can't collect contributions. Someone may have just changed that." };
  }
  const moved = await prisma.$transaction(async (tx) => {
    const before = await tx.contributor.findFirst({
      where: found,
      select: { name: true, collectorId: true, collector: { select: { name: true, phone: true } } },
    });
    const { count } = await tx.contributor.updateMany({ where: found, data: { collectorId: to } });
    if (!before || count === 0) return false;
    if (before.collectorId !== to) {
      const after = collectors.find((member) => member.userId === to)?.name;
      await record(tx, {
        eventId: event.id,
        actorId: session.userId,
        kind: "person_moved",
        subject: before.name,
        contributorId: id,
        changes: [{ what: "Collected by", before: before.collector && memberName(before.collector), after }],
      });
    }
    return true;
  });
  if (!moved) return gone;
  contributionsChanged(event.id);
}
