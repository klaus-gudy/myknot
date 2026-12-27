"use server";

import { requireContributorEditor, requireId, requireRecorder, revalidateContributorPages } from "@/lib/action-context";
import { listCollectors } from "@/lib/collectors";
import { contributorsIn, visibleContributors } from "@/lib/contributor-access";
import { Prisma } from "@/lib/generated/prisma/client";
import { MAX_AMOUNT, formatAmount, parseAmount } from "@/lib/money";
import { can } from "@/lib/permissions";
import { PHONE_ERROR, normalizePhone } from "@/lib/phone";
import { prisma } from "@/lib/prisma";

type ContributorValues = { name: string; phone: string; pledge: string };
export type ContributorFormState =
  | {
      status: "error";
      fieldErrors: Partial<ContributorValues>;
      formError?: string;
      values: ContributorValues;
    }
  | { status: "saved" }
  | undefined;

/** Validates the contributor form. A blank phone or pledge is allowed. */
function readContributorForm(formData: FormData) {
  const values: ContributorValues = {
    name: String(formData.get("name") ?? "").trim(),
    phone: String(formData.get("phone") ?? "").trim(),
    pledge: String(formData.get("pledge") ?? "").trim(),
  };
  const fieldErrors: Partial<ContributorValues> = {};

  if (values.name.length < 2 || values.name.length > 80) {
    fieldErrors.name = "Enter a name between 2 and 80 characters.";
  }
  const phone = values.phone ? normalizePhone(values.phone) : null;
  if (values.phone && !phone) fieldErrors.phone = PHONE_ERROR;
  const pledgeAmount = values.pledge ? parseAmount(values.pledge) : 0;
  if (pledgeAmount === null) {
    fieldErrors.pledge = `Enter a whole amount like 50,000, up to ${formatAmount(MAX_AMOUNT)}.`;
  }

  if (Object.keys(fieldErrors).length > 0 || pledgeAmount === null) {
    return { values, fieldErrors, data: null };
  }
  return { values, fieldErrors, data: { name: values.name, phone, pledgeAmount } };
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
async function duplicatePhone(eventId: string, me: Parameters<typeof visibleContributors>[0], phone: string | null) {
  const scope = visibleContributors(me);
  const visible =
    scope && (await prisma.contributor.count({ where: { ...contributorsIn(eventId, scope), phone } })) > 0;
  return {
    phone: visible
      ? "A contributor with this number is already on the list."
      : "This number is already in the event, but not with your people. Ask someone who sees everyone's contributions.",
  };
}

export async function createContributor(
  slug: string,
  _state: ContributorFormState,
  formData: FormData,
): Promise<ContributorFormState> {
  const { session, event, me } = await requireContributorEditor(slug);

  const { values, fieldErrors, data } = readContributorForm(formData);
  if (!data) return { status: "error", fieldErrors, values };

  try {
    await prisma.contributor.create({
      data: {
        ...data,
        eventId: event.id,
        createdById: session.userId,
        // Whoever collects adds their own people. Others can assign them later.
        collectorId: can(me, "contributions.collect") ? session.userId : null,
      },
    });
  } catch (error) {
    if (isDuplicatePhone(error)) {
      return { status: "error", fieldErrors: await duplicatePhone(event.id, me, data.phone), values };
    }
    throw error;
  }

  revalidateContributorPages(slug);
  return { status: "saved" };
}

export async function updateContributor(
  slug: string,
  contributorId: string,
  _state: ContributorFormState,
  formData: FormData,
): Promise<ContributorFormState> {
  const { event, me, scope } = await requireContributorEditor(slug);
  const id = requireId(contributorId, "contributor");

  const { values, fieldErrors, data } = readContributorForm(formData);
  if (!data) return { status: "error", fieldErrors, values };

  try {
    const updated = await prisma.contributor.updateMany({ where: { ...contributorsIn(event.id, scope), id }, data });
    if (updated.count === 0) {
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

  revalidateContributorPages(slug, id);
  return { status: "saved" };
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
  const { event, scope } = await requireContributorEditor(slug);
  const id = requireId(contributorId, "contributor");
  try {
    await prisma.contributor.deleteMany({ where: { ...contributorsIn(event.id, scope), id } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
      return { error: "They have payments recorded, so they can't be deleted. You can still edit their details." };
    }
    throw error;
  }
  revalidateContributorPages(slug, id);
}

/**
 * Makes a contributor another member's person, or nobody's (null), or returns
 * why not. Only for those who handle money: it decides who sees the person.
 */
export async function moveContributor(
  slug: string,
  contributorId: string,
  collectorId: string | null,
): Promise<{ error: string } | undefined> {
  const { event } = await requireRecorder(slug);
  const id = requireId(contributorId, "contributor");
  const to = collectorId === null ? null : requireId(collectorId, "member");

  if (to && !(await listCollectors(event.id)).some((member) => member.userId === to)) {
    return { error: "This member can't collect contributions. Someone may have just changed that." };
  }
  const moved = await prisma.contributor.updateMany({
    where: { ...contributorsIn(event.id, "everyone"), id },
    data: { collectorId: to },
  });
  if (moved.count === 0) return { error: "This contributor is no longer on the list. Someone may have deleted them." };
  revalidateContributorPages(slug, id);
}
