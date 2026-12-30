"use server";

import { revalidatePath } from "next/cache";
import { requireId, requirePermission } from "@/lib/action-context";
import { contributorsIn, onList } from "@/lib/contributor-access";
import { previewReminders, queueReminders } from "@/lib/messages/reminders";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

// SMS reminders. All of these reach only the signed-in member's own guests.

const requireSender = (slug: string) => requirePermission(slug, "send_sms", "send SMS");
const optionalId = (id: unknown) => (id === undefined ? undefined : requireId(id, "guest"));

/** What sending would do: to one guest, or without an id to everyone who is due. */
export async function previewSms(slug: string, contributorId?: string) {
  const { event, me } = await requireSender(slug);
  const preview = await previewReminders(event, me.userId, optionalId(contributorId));
  return preview && { ...preview, canSetFollowUps: can(me, "manage_event") };
}

/** Puts the SMS in the queue, or returns why not. */
export async function sendSms(
  slug: string,
  language: "SW" | "EN",
  contributorId?: string,
): Promise<{ queued: number } | { error: string }> {
  const { event, me } = await requireSender(slug);
  if (language !== "SW" && language !== "EN") throw new Error("Invalid language");
  const id = optionalId(contributorId);
  const done = await queueReminders(event, me.userId, { contributorId: id, language });
  revalidatePath(`/e/${slug}/guests`);
  if ("queued" in done && done.queued === 0) {
    return { error: id ? "This guest can't be sent an SMS any more." : "Nobody is due any more." };
  }
  return done;
}

/** Remembers that a guest doesn't want reminders, or takes that back. Nothing waiting for them goes out. */
export async function setNoReminders(slug: string, contributorId: string, off: boolean) {
  const { event, me } = await requireSender(slug);
  const own = contributorsIn(event.id, { collectorId: me.userId });
  await prisma.contributor.updateMany({
    where: { AND: [{ id: requireId(contributorId, "guest") }, own, onList("guests")] },
    data: { noRemindersAt: off === true ? new Date() : null },
  });
  revalidatePath(`/e/${slug}/guests`);
}

/** Lets reminders after the first go out without anyone pressing Send, for everyone's guests in the event. */
export async function setFollowUps(slug: string, on: boolean) {
  const { event, me } = await requireSender(slug);
  if (!can(me, "manage_event")) throw new Error("Not allowed to change the event");
  await prisma.event.update({ where: { id: event.id }, data: { followUps: on === true } });
}
