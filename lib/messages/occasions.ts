import { SENDS, sendsWhen } from "@/lib/event-status";
import { queueOccasion } from "@/lib/messages/queue";
import { loadTemplates } from "@/lib/messages/templates";
import type { Trigger } from "@/lib/messages/triggers";
import { PERSON, today } from "@/lib/messages/values";
import { prisma } from "@/lib/prisma";

// Turns what happened into messages, by the event's rules. Actions call these
// after their change is saved, never inside it: a message that can't be queued
// must not undo a payment.

const DAY = 24 * 60 * 60 * 1000;

async function happened(eventId: string, trigger: Trigger, contributorId: string, about: string, paymentId: string | null, now: Date) {
  const rules = await prisma.messageRule.findMany({
    where: { eventId, trigger, active: true, event: { smsLimit: { gt: 0 }, status: { in: SENDS.happened } } },
  });
  if (rules.length === 0) return 0;
  const [templates, person] = await Promise.all([
    loadTemplates(eventId),
    prisma.contributor.findFirst({ where: { id: contributorId, eventId }, select: PERSON }),
  ]);
  if (!person) return 0;
  let queued = 0;
  for (const { templateKey } of rules) {
    const template = templates.find((t) => t.key === templateKey);
    if (!template) continue;
    const occasion = [trigger, templateKey, contributorId, about].join(":");
    queued += await queueOccasion(eventId, template, person, { trigger, occasion, paymentId, now });
  }
  return queued;
}

/** Runs one of the below without letting it fail what the member just did. */
async function quietly(work: () => Promise<unknown>) {
  try {
    await work();
  } catch (error) {
    // Only the kind of error: its text could hold a phone.
    console.error(`An automatic message was not queued: ${(error as { code?: string }).code ?? (error as Error).name}`);
  }
}

/** After a pledge was made or changed. */
export const pledgeChanged = (eventId: string, contributorId: string, before: number, after: number, now = new Date()) =>
  quietly(async () => {
    if (after === before || after === 0) return;
    if (before === 0) return happened(eventId, "pledge_recorded", contributorId, "first", null, now);
    return happened(eventId, after > before ? "pledge_increased" : "pledge_reduced", contributorId, `${before}-${after}`, null, now);
  });

/** After a payment was recorded. The one that completes the pledge sends "paid in full" instead, if the event has that. */
export const paymentRecorded = (eventId: string, submissionId: string, now = new Date()) =>
  quietly(async () => {
    const payment = await prisma.payment.findUnique({ where: { eventId_submissionId: { eventId, submissionId } } });
    if (!payment) return;
    const { id, contributorId, completesPledge } = payment;
    if (completesPledge && (await happened(eventId, "pledge_settled", contributorId, id, id, now)) > 0) return;
    await happened(eventId, "payment_recorded", contributorId, id, id, now);
  });

export const paymentVoided = (eventId: string, paymentId: string, now = new Date()) =>
  quietly(async () => {
    const payment = await prisma.payment.findFirst({ where: { id: paymentId, eventId } });
    if (payment) await happened(eventId, "payment_voided", payment.contributorId, payment.id, payment.id, now);
  });

/**
 * Queues what is due today by a date. Only on the day itself: a rule turned on
 * late, or a sender that was off, must not write to everyone about last week.
 * If the date is moved, it is a new occasion.
 */
export async function queueDated(now = new Date()) {
  const rules = await prisma.messageRule.findMany({
    where: {
      active: true,
      OR: (["deadline", "wedding"] as const).map((trigger) => ({
        trigger,
        event: { smsLimit: { gt: 0 }, status: { in: sendsWhen(trigger) } },
      })),
    },
    include: { event: { select: { weddingDate: true, contributionDeadline: true } } },
  });
  let queued = 0;
  for (const { eventId, trigger, days, templateKey, event } of rules) {
    const date = trigger === "wedding" ? event.weddingDate : event.contributionDeadline;
    if (!date || date.getTime() + days * DAY !== today(now).getTime()) continue;
    const template = (await loadTemplates(eventId, templateKey))[0];
    if (!template) continue;
    const prefix = [trigger, days, date.toISOString().slice(0, 10), templateKey].join(":");
    const people = await prisma.contributor.findMany({
      // Those who already have it are left out here, as this runs every hour.
      where: { eventId, messages: { none: { occasion: { startsWith: `${prefix}:` } } } },
      select: PERSON,
    });
    for (const person of people) {
      queued += await queueOccasion(eventId, template, person, { trigger, occasion: `${prefix}:${person.id}`, now });
    }
  }
  return queued;
}
