"use server";

import { contributionsChanged, requireId, requirePeople, requirePermission } from "@/lib/action-context";
import { listCollectors } from "@/lib/collectors";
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
import { pledgeChanged } from "@/lib/messages/occasions";
import type { Permission } from "@/lib/permissions";
import { changeContributions } from "@/lib/pledge-completion";
import { prisma } from "@/lib/prisma";

export type ContributorFormState =
  | {
      status: "error";
      fieldErrors: Partial<ContributorValues>;
      formError?: string;
      values: ContributorValues;
    }
  | { status: "saved"; movedTo?: PeopleList }
  | undefined;

/** Reads and checks the contributor form. */
function readContributorForm(formData: FormData) {
  const values: ContributorValues = {
    name: String(formData.get("name") ?? "").trim(),
    phone: String(formData.get("phone") ?? "").trim(),
    pledge: String(formData.get("pledge") ?? "").trim(),
  };
  return { values, ...checkContributor(values) };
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

  let created: { id: string };
  try {
    created = await prisma.contributor.create({
      data: {
        ...data,
        eventId: event.id,
        createdById: session.userId,
        collectorId: session.userId,
      },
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
  const { event, me, people } = await requirePeople(slug, editablePeople, "change this person");
  const id = requireId(contributorId, "contributor");

  const { values, fieldErrors, data } = readContributorForm(formData);
  if (!data) return { status: "error", fieldErrors, values };

  // Only the form for everything about someone asks for it.
  const typed = formData.get("language");
  const language = typed === null ? undefined : typed === "SW" || typed === "EN" ? typed : null;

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
        pledgedBefore = (await tx.contributor.findUniqueOrThrow({ where: { id }, select: { pledgeAmount: true } })).pledgeAmount;
        return tx.contributor.updateMany({ where: { id, eventId: event.id }, data: { ...data, language } });
      }),
    );
    movedTo = done?.movedTo;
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
  const { event, people } = await requirePeople(slug, deletablePeople, "delete this person");
  const id = requireId(contributorId, "contributor");
  try {
    await prisma.contributor.deleteMany({ where: { AND: [{ id }, contributorsIn(event.id, people)] } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
      return { error: "They have payments recorded, so they can't be deleted. You can still edit their details." };
    }
    throw error;
  }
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
  const { event, people } = await requirePeople(slug, movablePeople, "move this person");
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
  const moved = await prisma.contributor.updateMany({ where: found, data: { collectorId: to } });
  if (moved.count === 0) return gone;
  contributionsChanged(event.id);
}
