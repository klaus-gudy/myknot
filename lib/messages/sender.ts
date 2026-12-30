import { isDaytime } from "@/lib/dates";
import type { Message } from "@/lib/generated/prisma/client";
import type { Problem } from "@/lib/messages/problems";
import type { SmsProvider } from "@/lib/messages/provider";
import { smsParts } from "@/lib/messages/engine";
import { prepare } from "@/lib/messages/prepare";
import { prisma } from "@/lib/prisma";

// Works through the queue. scripts/send-messages.ts calls these over and over.
// Several can run at once: a message belongs to whoever changes its status first.

const MINUTE = 60 * 1000;
/** Longer than a request to the provider can take. */
const STUCK_AFTER = 2 * MINUTE;
const TRIES = 3;
const TRY_AGAIN_AFTER = 15 * MINUTE;
/** When to ask whether it arrived, after each time it had not. Then it stays "sent". */
const ASK_AFTER = [1, 5, 30, 120, 720, 1440].map((minutes) => minutes * MINUTE);

const after = (now: Date, wait: number) => new Date(now.getTime() + wait);

/** Takes the message that waited longest, or null. Nobody else can take it after. */
async function claim(now: Date): Promise<Message | null> {
  for (;;) {
    const next = await prisma.message.findFirst({
      where: { status: "WAITING", nextAt: { lte: now } },
      orderBy: [{ nextAt: "asc" }, { id: "asc" }],
    });
    if (!next) return null;
    const taken = await prisma.message.updateMany({
      where: { id: next.id, status: "WAITING" },
      data: { status: "SENDING", claimedAt: now },
    });
    if (taken.count === 1) return next;
  }
}

/**
 * Sends the next SMS, if it is daytime and one is waiting. Returns what became
 * of it. `detail` says what is wrong with the account, and never holds a phone or a text.
 */
export async function sendNext(provider: SmsProvider, now = new Date()) {
  if (!isDaytime(now)) return null;
  const message = await claim(now);
  if (!message) return null;
  // Only while it is still ours: a sender that hung may have been given up on.
  const finish = (data: Partial<Pick<Message, "status" | "nextAt" | "attempts" | "providerId" | "sentAt">> & { problem?: Problem }) =>
    prisma.message.updateMany({ where: { id: message.id, status: "SENDING" }, data: { nextAt: null, ...data } });

  const ready = await prepare(message, now);
  if (ready.stop) {
    await finish({ status: "CANCELLED", problem: ready.stop });
    return { status: "CANCELLED" as const };
  }

  // Kept before it is sent, so that whatever may have gone out is known.
  const { phone, text, version } = ready;
  const parts = smsParts(text);
  await prisma.message.updateMany({ where: { id: message.id, status: "SENDING" }, data: { text, templateVersion: version, parts } });
  const sent = await provider.send(phone, text);
  switch (sent.result) {
    case "sent":
      await finish({ status: "SENT", providerId: sent.id, sentAt: now, attempts: 0, nextAt: after(now, ASK_AFTER[0]) });
      return { status: "SENT" as const };
    case "unsure":
      await finish({ status: "UNSURE", sentAt: now });
      return { status: "UNSURE" as const };
    case "refused":
      await finish({ status: "FAILED", problem: sent.problem });
      return { status: "FAILED" as const };
    case "later": {
      const attempts = message.attempts + 1;
      const again = attempts < TRIES;
      await finish({
        status: again ? "WAITING" : "FAILED",
        problem: sent.problem,
        attempts,
        nextAt: again ? after(now, TRY_AGAIN_AFTER) : null,
      });
      return { status: again ? ("WAITING" as const) : ("FAILED" as const), detail: sent.detail };
    }
  }
}

/** Those a sender took and never finished, because it stopped. They may have gone out, so they are not sent again. */
export async function giveUpStuck(now = new Date()) {
  const { count } = await prisma.message.updateMany({
    where: { status: "SENDING", claimedAt: { lt: after(now, -STUCK_AFTER) } },
    data: { status: "UNSURE", sentAt: now, nextAt: null },
  });
  return count;
}

/** Asks the provider about some that were sent. Notify Africa doesn't tell by itself. */
export async function askDelivery(provider: SmsProvider, now = new Date()) {
  const messages = await prisma.message.findMany({
    where: { status: "SENT", nextAt: { lte: now }, providerId: { not: null } },
    orderBy: { nextAt: "asc" },
    take: 20,
  });
  for (const { id, providerId, attempts } of messages) {
    const delivery = await provider.delivery(providerId!).catch(() => "on its way" as const);
    const wait = ASK_AFTER[attempts + 1];
    await prisma.message.updateMany({
      where: { id, status: "SENT" },
      data:
        delivery === "delivered"
          ? { status: "DELIVERED", nextAt: null }
          : delivery === "failed"
            ? { status: "FAILED", problem: "delivery" satisfies Problem, nextAt: null }
            : { attempts: attempts + 1, nextAt: wait ? after(now, wait) : null },
    });
  }
  return messages.length;
}
