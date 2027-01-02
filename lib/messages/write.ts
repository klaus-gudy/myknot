import type { MessageChannel, MessageLanguage, Prisma } from "@/lib/generated/prisma/client";
import { isIn } from "@/lib/messages/audiences";
import { render, smsParts } from "@/lib/messages/engine";
import { allTexts, textIn, type Template } from "@/lib/messages/templates";
import { moneyIn, valueReader, type Person } from "@/lib/messages/values";
import { sumPaid } from "@/lib/payments";

export type Written =
  | { text: string; subject: string | null; parts: number; language: MessageLanguage; version: number; missing: null }
  | { text: null; missing: string[] };

/**
 * Writes a template for people of the event. The language is the one asked for,
 * else the person's own, else the event's, and the other one if the text isn't
 * translated.
 */
export async function writer(eventId: string, templates: Template[], now: Date, db?: Prisma.TransactionClient) {
  const totals = moneyIn(templates.flatMap(allTexts)).ofEvent;
  const { event, valuesOf } = await valueReader(eventId, { totals }, now, db);
  return {
    event,
    async write(
      template: Template,
      person: Person,
      asked?: MessageLanguage | null,
      paymentId: string | null = null,
      channel: MessageChannel = "SMS",
    ): Promise<Written> {
      const chosen = textIn(template, asked ?? person.language ?? event.language, channel);
      if (!chosen) return { text: null, missing: [] };
      const values = await valuesOf(person, paymentId, chosen.language);
      const done = render(chosen.body, values);
      const subject = chosen.subject === null ? null : render(chosen.subject, values);
      if (done.text === null || subject?.text === null) {
        return { text: null, missing: [...new Set([...(done.missing ?? []), ...(subject?.missing ?? [])])] };
      }
      const parts = channel === "SMS" ? smsParts(done.text) : 0;
      // A name could bring a line break, which a subject can't have.
      return { text: done.text, subject: subject && subject.text.replace(/\s+/g, " "), parts, language: chosen.language, version: chosen.version, missing: null };
    },
  };
}

/** Whether the person is still someone the template is for. */
export function fits(template: Template, person: Person, paymentId: string | null = null) {
  const payment = person.payments.find((p) => p.id === paymentId) ?? null;
  return isIn(template.audience, { pledged: person.pledgeAmount, paid: sumPaid(person.payments), payment });
}
