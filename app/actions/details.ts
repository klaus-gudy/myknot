"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/action-context";
import { STATUSES, isStatus } from "@/lib/event-status";
import { reachedShare } from "@/lib/goal";
import { differences, record } from "@/lib/history";
import { DETAIL_LIMITS, PAYMENT_WAYS, type DetailValues } from "@/lib/messages/details";
import { AMOUNT_ERROR, parseAmount } from "@/lib/money";
import { PHONE_ERROR, formatPhone, normalizePhone } from "@/lib/phone";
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
  const { session, event } = await requirePermission(slug, "manage_event", "change the event");
  const text = (name: string) => String(formData.get(name) ?? "").trim();
  const chosen = formData.getAll("paymentWays");
  const paymentWays = PAYMENT_WAYS.filter((way) => chosen.includes(way));
  // Left out, it stays as it is.
  const status = formData.get("status") ?? event.status;
  if (!isStatus(status)) throw new Error("Invalid status");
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
    location: text("location"),
    description: text("description"),
    contactName: text("contactName"),
    contactPhone: text("contactPhone"),
    paymentWays: paymentWays.join(", "),
    status,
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
  const contactPhone = values.contactPhone ? normalizePhone(values.contactPhone) : null;
  if (values.contactPhone && !contactPhone) errors.contactPhone = PHONE_ERROR;
  if (Object.keys(errors).length > 0) return { status: "error", errors, values };

  const orNull = (name: keyof typeof DETAIL_LIMITS) => values[name] || null;
  await prisma.$transaction(async (tx) => {
    // Locked, so that what the history says it was before is what it was.
    await tx.$queryRaw`SELECT 1 FROM "Event" WHERE "id" = ${event.id} FOR NO KEY UPDATE`;
    const before = await tx.event.findUniqueOrThrow({ where: { id: event.id } });
    const after = await tx.event.update({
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
        location: orNull("location"),
        description: orNull("description"),
        contactName: orNull("contactName"),
        contactPhone,
        paymentWays,
        status,
      },
    });
    // What this goal already reached is no news.
    if (after.target !== before.target) {
      await tx.event.update({ where: { id: event.id }, data: { goalShare: await reachedShare(tx, event.id, target) } });
    }
    const day = (date: Date | null) => date?.toISOString().slice(0, 10) ?? null;
    const change = (what: string, of: (e: typeof before) => string | number | null) => ({ what, before: of(before), after: of(after) });
    const changes = differences([
      change("Bride", (e) => e.brideName),
      change("Groom", (e) => e.groomName),
      change("Date", (e) => day(e.weddingDate)),
      change("Time", (e) => e.weddingTime),
      change("Place", (e) => e.venue),
      change("Committee name", (e) => e.committeeName),
      change("Last day to contribute", (e) => day(e.contributionDeadline)),
      change("Goal", (e) => e.target),
      change("How to pay", (e) => e.paymentInstructions),
      change("Payment number", (e) => e.paymentPhone),
      change("Bank account", (e) => e.bankDetails),
      change("Language", (e) => (e.language === "EN" ? "English" : "Kiswahili")),
      change("Where the place is", (e) => e.location),
      change("About the wedding", (e) => e.description),
      change("Contact person", (e) => e.contactName),
      change("Contact's phone", (e) => e.contactPhone && formatPhone(e.contactPhone)),
      change("Ways to pay", (e) => e.paymentWays.join(", ")),
      change("Status", (e) => STATUSES[e.status].name),
    ]);
    if (changes.length > 0) await record(tx, { eventId: event.id, actorId: session.userId, kind: "wedding_changed", changes });
  });
  revalidatePath(`/e/${slug}`, "layout");
  return { status: "saved", values: { ...values, contactPhone: contactPhone ? formatPhone(contactPhone) : "" } };
}
