import { visiblePeople } from "@/lib/contributor-access";
import type { MessageChannel } from "@/lib/generated/prisma/client";
import { can } from "@/lib/permissions";

type Member = Parameters<typeof visiblePeople>[0];

/**
 * Whether the member may invite their own guests from their own WhatsApp. It is
 * their own link from their own phone, so it doesn't take `send_sms`.
 */
export const mayUseWhatsApp = (me: Member) => can(me, "share_pledge_link") && visiblePeople(me).guests !== null;

/** The ways this member can have myknot write to their own people. The event needs some SMS or emails for it. */
export const waysToSend = (me: Member, event: { smsLimit: number; emailLimit: number }): MessageChannel[] => [
  ...(event.smsLimit > 0 && can(me, "send_sms") ? (["SMS"] as const) : []),
  ...(event.emailLimit > 0 && can(me, "send_email") ? (["EMAIL"] as const) : []),
];

/** The ways this member can invite guests, the quickest first. */
export const waysToInvite = (me: Member, event: Parameters<typeof waysToSend>[1]): MessageChannel[] => [
  ...waysToSend(me, event),
  ...(mayUseWhatsApp(me) ? (["WHATSAPP"] as const) : []),
];
