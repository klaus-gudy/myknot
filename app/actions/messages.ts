"use server";

import { revalidatePath } from "next/cache";
import { requireId, requireIds, requireMember, requirePermission } from "@/lib/action-context";
import { onList, visiblePayments } from "@/lib/contributor-access";
import { record } from "@/lib/history";
import { OWN_AUDIENCES } from "@/lib/messages/audiences";
import { GUEST_STEPS } from "@/lib/messages/catalogue";
import { mayUseWhatsApp } from "@/lib/messages/channels";
import { keepWhatsApp, previewMessages, queueMessages, queueTest } from "@/lib/messages/queue";
import { publicAddress } from "@/lib/messages/settings";
import { isUsable, loadTemplates, type Template } from "@/lib/messages/templates";
import { moneyIn } from "@/lib/messages/values";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

// Sending by hand. All of these reach only the signed-in member's own people.

type SmsRequest = {
  templateKey?: string;
  contributorId?: string;
  contributorIds?: string[];
  language?: "SW" | "EN";
  channel?: "SMS" | "WHATSAPP";
};

const requireSender = (slug: string) => requirePermission(slug, "send_sms", "send SMS");

/** For what those who send SMS and those who invite on WhatsApp both do. */
async function requireMessenger(slug: string) {
  const access = await requireMember(slug);
  if (!can(access.me, "send_sms") && !mayUseWhatsApp(access.me)) throw new Error("Not allowed to send messages");
  return access;
}

/** Arguments come from the browser, so each is checked before it is used. */
function readRequest(asked: SmsRequest): SmsRequest {
  const { templateKey, contributorId, contributorIds, language, channel = "SMS" } = asked ?? {};
  if (channel !== "SMS" && channel !== "WHATSAPP") throw new Error("Invalid channel");
  if (language !== undefined && language !== "SW" && language !== "EN") throw new Error("Invalid language");
  return {
    templateKey: templateKey === undefined ? undefined : requireId(templateKey, "template"),
    contributorId: contributorId === undefined ? undefined : requireId(contributorId, "contributor"),
    contributorIds: contributorIds === undefined ? undefined : requireIds(contributorIds, "contributor"),
    language,
    channel,
  };
}

/** The finished text is shown before it is sent, so it may only tell what the member can see elsewhere. */
function mayRead(me: Awaited<ReturnType<typeof requireSender>>["me"], { SW, EN }: Template) {
  const { ofEvent, ofPerson } = moneyIn([SW.body, EN.body]);
  return (!ofEvent || can(me, "see_all_totals")) && (!ofPerson || visiblePayments(me) !== null);
}

async function requireReadable(slug: string, asked: SmsRequest) {
  const request = readRequest(asked);
  const access = await (request.channel === "WHATSAPP" ? requireMessenger(slug) : requireSender(slug));
  const isWhatsApp = request.channel === "WHATSAPP";
  if (isWhatsApp && !mayUseWhatsApp(access.me)) throw new Error("Not allowed to invite on WhatsApp");
  const keys: readonly string[] = request.templateKey ? [request.templateKey] : GUEST_STEPS;
  const used = (await loadTemplates(access.event.id)).filter((t) => keys.includes(t.key));
  // WhatsApp is for inviting guests only.
  if (isWhatsApp && used.some((t) => t.audience !== "guests")) throw new Error("Not allowed to send this message");
  if (used.length === 0 || !used.every((t) => mayRead(access.me, t))) throw new Error("Not allowed to send this message");
  return { ...access, request };
}

/** The templates the member can choose from, for people on one of the two lists. */
export async function smsChoices(slug: string, list: "guests" | "contributors") {
  const { event, me } = await (list === "guests" ? requireMessenger(slug) : requireSender(slug));
  return (await loadTemplates(event.id))
    .filter(
      (t) =>
        isUsable(t) &&
        OWN_AUDIENCES.some((a) => a === t.audience) &&
        (t.audience === "guests") === (list === "guests") &&
        mayRead(me, t),
    )
    .map(({ key, name, category }) => ({ key, name, category }));
}

/** What sending would do: to one person, or without an id to everyone it is for. */
export async function previewSms(slug: string, asked: SmsRequest) {
  const { event, me, request } = await requireReadable(slug, asked);
  return {
    ...(await previewMessages(event, me.userId, request)),
    canSetFollowUps: request.channel === "SMS" && can(me, "manage_event"),
    /** Until myknot is online guests can't open a pledge link, so the texts leave it out. */
    linksWork: publicAddress() !== null,
  };
}

/** Puts the SMS in the queue, or returns why not. */
export async function sendSms(slug: string, asked: SmsRequest): Promise<{ queued: number } | { error: string }> {
  const { event, me, request } = await requireReadable(slug, { ...asked, channel: "SMS" });
  const done = await queueMessages(event, me.userId, request);
  revalidatePath(`/e/${slug}/guests`);
  revalidatePath(`/e/${slug}/contributors`);
  if ("queued" in done && done.queued === 0) {
    return { error: request.contributorId ? "They can't be sent this SMS any more." : "Nobody is due any more." };
  }
  return done;
}

/** Keeps that the member opened the chat with one of their guests, or returns why they can't be asked. */
export async function openedWhatsApp(slug: string, asked: SmsRequest) {
  const { event, me, request } = await requireReadable(slug, { ...asked, channel: "WHATSAPP" });
  const { templateKey, language } = request;
  const done = await keepWhatsApp(event, me.userId, {
    contributorId: requireId(request.contributorId, "contributor"),
    templateKey,
    language,
  });
  revalidatePath(`/e/${slug}/guests`);
  return done;
}

/** Sends the member themself a template with made-up facts. */
export async function sendTestSms(slug: string, templateKey: string, language: "SW" | "EN") {
  const { event, me } = await requireSender(slug);
  const request = readRequest({ templateKey, language });
  return queueTest(event, me.userId, request.templateKey!, request.language!);
}

/** Remembers that someone doesn't want messages, or takes that back. Nothing waiting for them goes out. */
export async function setNoReminders(slug: string, contributorId: string, off: boolean) {
  const { event, me } = await requireMessenger(slug);
  const id = requireId(contributorId, "contributor");
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.contributor.updateMany({
      where: {
        id,
        eventId: event.id,
        collectorId: me.userId,
        // Those who only invite on WhatsApp decide it for guests only.
        ...(!can(me, "send_sms") && onList("guests")),
        noRemindersAt: off === true ? null : { not: null },
      },
      data: { noRemindersAt: off === true ? new Date() : null },
    });
    if (count === 0) return;
    const { name } = await tx.contributor.findUniqueOrThrow({ where: { id } });
    const kind = off === true ? "messages_off" : "messages_on";
    await record(tx, { eventId: event.id, actorId: me.userId, kind, subject: name, contributorId: id });
  });
  revalidatePath(`/e/${slug}/guests`);
  revalidatePath(`/e/${slug}/contributors`);
}

/** Lets reminders after the first go out without anyone pressing Send, for everyone's guests in the event. */
export async function setFollowUps(slug: string, on: boolean) {
  const { event, me } = await requireSender(slug);
  if (!can(me, "manage_event")) throw new Error("Not allowed to change the event");
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.event.updateMany({ where: { id: event.id, followUps: on !== true }, data: { followUps: on === true } });
    const onOff = (value: boolean) => (value ? "on" : "off");
    const changes = [{ what: "Automatic reminders", before: onOff(on !== true), after: onOff(on === true) }];
    if (count > 0) await record(tx, { eventId: event.id, actorId: me.userId, kind: "follow_ups", changes });
  });
}
