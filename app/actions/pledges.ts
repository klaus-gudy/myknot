"use server";

import { revalidatePath } from "next/cache";
import { contributionsChanged, requirePermission } from "@/lib/action-context";
import { takeAttempt, visitorAddress, waitText } from "@/lib/auth/limits";
import { takesPledges } from "@/lib/event-status";
import { Prisma, type EventStatus } from "@/lib/generated/prisma/client";
import { differences, record } from "@/lib/history";
import { pledgeChanged } from "@/lib/messages/occasions";
import { publicAddress } from "@/lib/messages/settings";
import { AMOUNT_ERROR, parseAmount } from "@/lib/money";
import { PHONE_ERROR, normalizePhone } from "@/lib/phone";
import { markCompletingPayments } from "@/lib/pledge-completion";
import { MAX_PER_HOUR, findLink, findOwnLinkCode, generateLinkCode } from "@/lib/pledges";
import { prisma } from "@/lib/prisma";

const requireCollector = (slug: string) => requirePermission(slug, "share_pledge_link", "share a pledge link");

const isDuplicate = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

/** Makes sure an invitation can hold the member's own link, once guests can open links at all. */
export async function ensurePledgeLink(slug: string) {
  const { session, event } = await requireCollector(slug);
  if (publicAddress() === null || (await findOwnLinkCode(event.id, session.userId))) return;
  try {
    await prisma.pledgeLink.create({ data: { eventId: event.id, userId: session.userId, code: generateLinkCode() } });
  } catch (error) {
    // Opened twice at the same moment: the other one made it.
    if (!isDuplicate(error)) throw error;
  }
  revalidatePath(`/e/${slug}/contributors`);
  revalidatePath(`/e/${slug}/guests`);
}

/** Gives the signed-in member a new link of their own. The one they had stops working. */
export async function createPledgeLink(slug: string) {
  const { session, event } = await requireCollector(slug);
  const own = { eventId: event.id, userId: session.userId };
  try {
    await prisma.$transaction([
      prisma.pledgeLink.updateMany({ where: { ...own, offAt: null }, data: { offAt: new Date() } }),
      prisma.pledgeLink.create({ data: { ...own, code: generateLinkCode() } }),
    ]);
  } catch (error) {
    // A second click made one at the same moment. The page shows that one.
    if (!isDuplicate(error)) throw error;
  }
  revalidatePath(`/e/${slug}/contributors`);
  revalidatePath(`/e/${slug}/guests`);
}

/** Turns off the signed-in member's own link. Pledges already sent stay. */
export async function turnOffPledgeLink(slug: string) {
  const { session, event } = await requireCollector(slug);
  await prisma.pledgeLink.updateMany({
    where: { eventId: event.id, userId: session.userId, offAt: null },
    data: { offAt: new Date() },
  });
  revalidatePath(`/e/${slug}/contributors`);
  revalidatePath(`/e/${slug}/guests`);
}

type PledgeValues = { name: string; phone: string; amount: string };
export type PledgeFormState =
  | { status: "error"; fieldErrors: Partial<PledgeValues>; formError?: string; values: PledgeValues }
  | { status: "sent" }
  | undefined;

/** Validates the public form. Everything is required. */
function readPledgeForm(formData: FormData) {
  const text = (name: string) =>
    String(formData.get(name) ?? "")
      .replace(/[\s\p{Cc}]+/gu, " ")
      .trim();
  const values: PledgeValues = { name: text("name"), phone: text("phone"), amount: text("amount") };
  const fieldErrors: Partial<PledgeValues> = {};

  if (values.name.length < 2 || values.name.length > 80) {
    fieldErrors.name = "Enter a name between 2 and 80 characters.";
  }
  const phone = normalizePhone(values.phone);
  if (!phone) fieldErrors.phone = PHONE_ERROR;
  const amount = parseAmount(values.amount);
  if (!amount) fieldErrors.amount = AMOUNT_ERROR;

  if (Object.keys(fieldErrors).length > 0 || !phone || !amount) return { values, fieldErrors, data: null };
  return { values, fieldErrors, data: { name: values.name, phone, amount } };
}

/**
 * Anyone can call this, without an account. The person becomes a contributor of
 * the link's member at once. If their phone is already in the event, only their
 * pledge changes. The answer is the same either way, so it can't be used to find
 * out who is contributing: never let it depend on what was found.
 */
export async function submitPledge(
  code: string,
  _state: PledgeFormState,
  formData: FormData,
): Promise<PledgeFormState> {
  const { values, fieldErrors, data } = readPledgeForm(formData);
  const failed = (formError: string): PledgeFormState => ({ status: "error", fieldErrors: {}, formError, values });
  const linkOff = failed("This link isn't working. Ask the person who sent it.");

  const closed = failed("This wedding isn't collecting pledges any more. Thank you for wanting to help.");

  const link = await findLink(code);
  if (!link) return linkOff;
  if (!link.open) return closed;
  // People can't see this field. Simple bots fill it in; let them think it worked.
  if (formData.get("extra")) return { status: "sent" };
  if (!data) return { status: "error", fieldErrors, values };

  // The link has a limit too. This one keeps a single visitor from using that up for everyone.
  const { wait } = await takeAttempt({ pledgeByAddress: await visitorAddress() });
  if (wait > 0) return failed(`Many pledges came from here just now. Please wait ${waitText(wait)} and try again.`);

  const { eventId, userId } = link;
  const person = { eventId, phone: data.phone };
  let changed: { id: string; before: number } | undefined;
  const refused = await prisma.$transaction(async (tx) => {
    // One pledge at a time per link, so a flood can't slip past the limit, and
    // none can arrive after the link was turned off.
    const working = await tx.$queryRaw<unknown[]>`
      SELECT 1 FROM "PledgeLink" WHERE "id" = ${link.id} AND "offAt" IS NULL FOR UPDATE`;
    if (working.length === 0) return linkOff;
    // Waits for someone who is closing it right now.
    const [{ status }] = await tx.$queryRaw<{ status: EventStatus }[]>`SELECT "status" FROM "Event" WHERE "id" = ${eventId} FOR SHARE`;
    if (!takesPledges(status)) return closed;

    const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
    if ((await tx.pledgeRequest.count({ where: { linkId: link.id, createdAt: { gt: hourAgo } } })) >= MAX_PER_HOUR) {
      return failed("This link is getting a lot of pledges right now. Please try again later.");
    }

    // The database allows a phone once per event, so two links can't both add it.
    const added = await tx.contributor.createMany({
      data: [{ ...person, name: data.name, pledgeAmount: data.amount, collectorId: userId }],
      skipDuplicates: true,
    });
    const before = added.count === 0 ? await tx.contributor.findUnique({ where: { eventId_phone: person } }) : null;
    if (added.count === 0) {
      // Whoever pledges takes part again.
      await tx.contributor.updateMany({ where: person, data: { pledgeAmount: data.amount, inactiveAt: null } });
    }
    const { id, name, pledgeRequests } = await tx.contributor.findUniqueOrThrow({
      where: { eventId_phone: person },
      select: { id: true, name: true, pledgeRequests: { orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 1 } },
    });
    changed = { id, before: before?.pledgeAmount ?? 0 };
    if (added.count === 0) await markCompletingPayments(tx, eventId, [id]);
    // The same form sent twice, by a double tap or a lost connection, is one pledge.
    const last = pledgeRequests[0];
    if (last?.linkId !== link.id || last.amount !== data.amount || last.name !== data.name) {
      await tx.pledgeRequest.create({ data: { ...data, eventId, linkId: link.id, contributorId: id } });
      await record(tx, {
        eventId,
        actorId: null,
        kind: "pledge_by_link",
        subject: name,
        contributorId: id,
        changes: [
          { what: "Pledge", before: before?.pledgeAmount ?? 0, after: data.amount },
          ...differences([{ what: "Name typed", after: data.name === name ? null : data.name }]),
        ],
      });
    }
  });
  if (refused) return refused;

  contributionsChanged(eventId);
  if (changed) await pledgeChanged(eventId, changed.id, changed.before, data.amount);
  return { status: "sent" };
}
