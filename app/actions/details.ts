"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/action-context";
import { DETAIL_LIMITS, type DetailValues } from "@/lib/messages/details";
import { AMOUNT_ERROR, parseAmount } from "@/lib/money";
import { prisma } from "@/lib/prisma";

export type DetailsState =
  | { status: "error"; errors: Partial<Record<keyof DetailValues, string>>; values: DetailValues }
  | { status: "saved"; values: DetailValues }
  | undefined;

/** A day from a date field as midnight UTC, null if empty, or undefined if it isn't one. */
function readDay(text: string): Date | null | undefined {
  if (!text) return null;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(text) ? new Date(`${text}T00:00:00Z`) : null;
  if (!day || Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== text) return undefined;
  return day.getUTCFullYear() >= 2000 && day.getUTCFullYear() < 2100 ? day : undefined;
}

/** Saves what messages can tell about the wedding. Everything may be left empty. */
export async function saveDetails(slug: string, _state: DetailsState, formData: FormData): Promise<DetailsState> {
  const { event } = await requirePermission(slug, "manage_event", "change the event");
  const text = (name: string) => String(formData.get(name) ?? "").trim();
  const values: DetailValues = {
    brideName: text("brideName"),
    groomName: text("groomName"),
    weddingDate: text("weddingDate"),
    weddingTime: text("weddingTime"),
    venue: text("venue"),
    committeeName: text("committeeName"),
    contributionDeadline: text("contributionDeadline"),
    target: text("target"),
    paymentInstructions: text("paymentInstructions"),
    paymentPhone: text("paymentPhone"),
    bankDetails: text("bankDetails"),
    language: text("language") === "EN" ? "EN" : "SW",
    cancelled: formData.get("cancelled") ? "yes" : "",
  };
  const errors: Partial<Record<keyof DetailValues, string>> = {};
  for (const [name, limit] of Object.entries(DETAIL_LIMITS) as [keyof typeof DETAIL_LIMITS, number][]) {
    if (values[name].length > limit) errors[name] = `Keep it under ${limit} characters.`;
  }
  const weddingDate = readDay(values.weddingDate);
  if (weddingDate === undefined) errors.weddingDate = "Choose a date.";
  const contributionDeadline = readDay(values.contributionDeadline);
  if (contributionDeadline === undefined) errors.contributionDeadline = "Choose a date.";
  const target = values.target ? parseAmount(values.target) : null;
  if (values.target && !target) errors.target = AMOUNT_ERROR;
  if (Object.keys(errors).length > 0) return { status: "error", errors, values };

  const { cancelledAt } = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
  const orNull = (name: keyof typeof DETAIL_LIMITS) => values[name] || null;
  await prisma.event.update({
    where: { id: event.id },
    data: {
      brideName: orNull("brideName"),
      groomName: orNull("groomName"),
      weddingDate,
      weddingTime: orNull("weddingTime"),
      venue: orNull("venue"),
      committeeName: orNull("committeeName"),
      contributionDeadline,
      target,
      paymentInstructions: orNull("paymentInstructions"),
      paymentPhone: orNull("paymentPhone"),
      bankDetails: orNull("bankDetails"),
      language: values.language,
      cancelledAt: values.cancelled ? (cancelledAt ?? new Date()) : null,
    },
  });
  revalidatePath(`/e/${slug}`, "layout");
  return { status: "saved", values };
}
