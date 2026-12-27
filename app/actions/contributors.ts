"use server";

import { revalidatePath } from "next/cache";
import { requireId, requireRecorder } from "@/lib/action-context";
import { Prisma } from "@/lib/generated/prisma/client";
import { MAX_AMOUNT, formatAmount, parseAmount } from "@/lib/money";
import { normalizePhone } from "@/lib/phone";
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
  if (values.phone && !phone) fieldErrors.phone = "Enter a valid phone number, or leave it empty.";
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

const DUPLICATE_PHONE = { phone: "A contributor with this number is already on the list." };

/** The list, the dashboard and the contributor's own page all show their figures. */
function revalidateContributorPages(slug: string, contributorId?: string) {
  if (contributorId) revalidatePath(`/e/${slug}/contributors/${contributorId}`);
  revalidatePath(`/e/${slug}/contributors`);
  revalidatePath(`/e/${slug}`);
}

export async function createContributor(
  slug: string,
  _state: ContributorFormState,
  formData: FormData,
): Promise<ContributorFormState> {
  const { session, event } = await requireRecorder(slug);

  const { values, fieldErrors, data } = readContributorForm(formData);
  if (!data) return { status: "error", fieldErrors, values };

  try {
    await prisma.contributor.create({
      data: { ...data, eventId: event.id, createdById: session.userId },
    });
  } catch (error) {
    if (isDuplicatePhone(error)) return { status: "error", fieldErrors: DUPLICATE_PHONE, values };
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
  const { event } = await requireRecorder(slug);
  const id = requireId(contributorId, "contributor");

  const { values, fieldErrors, data } = readContributorForm(formData);
  if (!data) return { status: "error", fieldErrors, values };

  try {
    const updated = await prisma.contributor.updateMany({ where: { id, eventId: event.id }, data });
    if (updated.count === 0) {
      return {
        status: "error",
        fieldErrors: {},
        formError: "This contributor is no longer on the list. Someone may have deleted them.",
        values,
      };
    }
  } catch (error) {
    if (isDuplicatePhone(error)) return { status: "error", fieldErrors: DUPLICATE_PHONE, values };
    throw error;
  }

  revalidateContributorPages(slug, id);
  return { status: "saved" };
}

/**
 * Deletes a contributor, or returns why not. Does nothing if they are already
 * gone. The database refuses anyone with payments, so a payment being saved at
 * the same moment can't be lost.
 */
export async function deleteContributor(
  slug: string,
  contributorId: string,
): Promise<{ error: string } | undefined> {
  const { event } = await requireRecorder(slug);
  const id = requireId(contributorId, "contributor");
  try {
    await prisma.contributor.deleteMany({ where: { id, eventId: event.id } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
      return { error: "They have payments recorded, so they can't be deleted. You can still edit their details." };
    }
    throw error;
  }
  revalidateContributorPages(slug, id);
}
