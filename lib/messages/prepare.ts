import { sendsWhen } from "@/lib/event-status";
import type { Message } from "@/lib/generated/prisma/client";
import { render } from "@/lib/messages/engine";
import type { Problem } from "@/lib/messages/problems";
import { canGetSms, maySend } from "@/lib/messages/queue";
import { isUsable, loadTemplate, textIn } from "@/lib/messages/templates";
import { PERSON } from "@/lib/messages/values";
import { exampleValues } from "@/lib/messages/variables";
import { fits, writer } from "@/lib/messages/write";
import { prisma } from "@/lib/prisma";

type Ready = { phone: string; text: string; version: number; stop?: undefined } | { stop: Problem };

/**
 * What to send for a queued message, written now with the facts of this moment,
 * or why it must not go out: since it was queued the person may have paid, moved
 * or said no, and the template or the rule may have been turned off.
 */
export async function prepare(message: Message, now: Date): Promise<Ready> {
  const { eventId, contributorId, sentById, templateKey, trigger } = message;
  const event = await prisma.event.findUniqueOrThrow({ where: { id: eventId } });
  if (event.smsLimit === 0) return { stop: "not_allowed" };
  if (sentById && !(await maySend(event.slug, sentById))) return { stop: "not_allowed" };

  const template = await loadTemplate(eventId, templateKey);
  if (message.isTest) {
    const user = sentById && (await prisma.user.findUnique({ where: { id: sentById }, select: { phone: true } }));
    const text = template && textIn(template, message.language);
    const example = text && render(text.body, exampleValues(text.language));
    if (!user || !example?.text) return { stop: "missing" };
    return canGetSms(user.phone) ? { phone: user.phone, text: example.text, version: text!.version } : { stop: "number" };
  }

  if (!contributorId || (!sentById && !trigger)) return { stop: "not_allowed" };
  if (message.automatic && !sendsWhen(trigger).includes(event.status)) return { stop: "event_cancelled" };
  if (!isUsable(template)) return { stop: "turned_off" };
  if (trigger && (await prisma.messageRule.count({ where: { eventId, trigger, templateKey, active: true } })) === 0) {
    return { stop: "turned_off" };
  }
  const person = await prisma.contributor.findFirst({
    // What a member sends goes to their own people only.
    where: { id: contributorId, eventId, ...(sentById && { collectorId: sentById }) },
    select: PERSON,
  });
  if (!person) return { stop: "not_allowed" };
  if (person.inactiveAt) return { stop: "inactive" };
  if (person.noRemindersAt) return { stop: "no_reminders" };
  if (!canGetSms(person.phone)) return { stop: "number" };
  if (!fits(template, person, message.paymentId)) return { stop: "outdated" };

  const { write } = await writer(eventId, [template], now);
  const written = await write(template, person, message.language, message.paymentId);
  if (written.text === null) return { stop: "missing" };
  return { phone: person.phone, text: written.text, version: written.version };
}
