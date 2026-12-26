"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth/session";
import { getEventForMember } from "@/lib/events";
import { Prisma } from "@/lib/generated/prisma/client";
import { MAX_AMOUNT, formatAmount, parseAmount } from "@/lib/money";
import { can } from "@/lib/permissions";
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

/** Loads the signed-in user's membership in the event and checks they may record contributions. */
async function requireRecorder(slug: string) {
  const session = await getSession();
  if (!session) redirect("/login");
  const access = await getEventForMember(slug, session.userId);
  if (!access) throw new Error("Not a member of this event");
  const me = { isOwner: access.isOwner, permissions: access.membership.role.permissions };
  if (!can(me, "contributions.record")) throw new Error("Not allowed to record contributions");
  return { session, event: access.event };
}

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

/** Arguments come from the browser, where a query object could be sent instead of an id. */
function requireId(id: unknown): string {
  if (typeof id !== "string" || !id) throw new Error("Invalid contributor id");
  return id;
}

/** The list and the dashboard both show contributor figures. */
function revalidateContributorPages(slug: string) {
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
  const id = requireId(contributorId);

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

  revalidateContributorPages(slug);
  return { status: "saved" };
}

/** Deletes a contributor. Does nothing if they are already gone. */
export async function deleteContributor(slug: string, contributorId: string) {
  const { event } = await requireRecorder(slug);
  await prisma.contributor.deleteMany({ where: { id: requireId(contributorId), eventId: event.id } });
  revalidateContributorPages(slug);
}
