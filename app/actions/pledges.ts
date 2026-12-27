"use server";

import {
  requireContributorEditor,
  requireId,
  requirePermission,
  revalidateContributorPages,
} from "@/lib/action-context";
import { contributorsIn } from "@/lib/contributor-access";
import { Prisma } from "@/lib/generated/prisma/client";
import { AMOUNT_ERROR, parseAmount } from "@/lib/money";
import { PHONE_ERROR, normalizePhone } from "@/lib/phone";
import { MAX_PER_HOUR, MAX_WAITING, findWorkingLink, generateLinkCode, pledgesIn } from "@/lib/pledges";
import { prisma } from "@/lib/prisma";

const requireCollector = (slug: string) => requirePermission(slug, "contributions.collect", "collect contributions");

const isDuplicate = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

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
  revalidateContributorPages(slug);
}

/** Turns off the signed-in member's own link. Pledges already waiting stay. */
export async function turnOffPledgeLink(slug: string) {
  const { session, event } = await requireCollector(slug);
  await prisma.pledgeLink.updateMany({
    where: { eventId: event.id, userId: session.userId, offAt: null },
    data: { offAt: new Date() },
  });
  revalidateContributorPages(slug);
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
 * Anyone can call this, without an account. It only ever adds a waiting pledge,
 * and answers the same whether or not the phone is known, so it can't be used
 * to find out who is contributing. Never look up contributors here.
 */
export async function submitPledge(
  code: string,
  _state: PledgeFormState,
  formData: FormData,
): Promise<PledgeFormState> {
  const { values, fieldErrors, data } = readPledgeForm(formData);
  const failed = (formError: string): PledgeFormState => ({ status: "error", fieldErrors: {}, formError, values });
  const linkOff = failed("This link isn't working. Ask the person who sent it.");

  const link = await findWorkingLink(code);
  if (!link) return linkOff;
  // People can't see this field. Simple bots fill it in; let them think it worked.
  if (formData.get("extra")) return { status: "sent" };
  if (!data) return { status: "error", fieldErrors, values };

  return prisma.$transaction(async (tx): Promise<PledgeFormState> => {
    // One pledge at a time per link, so a flood can't slip past the limits, and
    // none can arrive after the link was turned off.
    const working = await tx.$queryRaw<unknown[]>`
      SELECT 1 FROM "PledgeLink" WHERE "id" = ${link.id} AND "offAt" IS NULL FOR UPDATE`;
    if (working.length === 0) return linkOff;

    const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const waiting = await tx.pledgeRequest.count({ where: { linkId: link.id, status: "WAITING" } });
    const recent = await tx.pledgeRequest.count({ where: { linkId: link.id, createdAt: { gt: hourAgo } } });
    if (waiting >= MAX_WAITING || recent >= MAX_PER_HOUR) {
      return failed("This link is getting a lot of pledges right now. Please try again later.");
    }

    // The same form sent twice, by a double tap or a lost connection.
    const same = { ...data, eventId: link.eventId, linkId: link.id };
    if ((await tx.pledgeRequest.count({ where: { ...same, status: "WAITING" } })) === 0) {
      await tx.pledgeRequest.create({ data: same });
    }
    return { status: "sent" };
  });
}

/** Stops a transaction, undoing it, with something to tell the member. */
class Refused extends Error {}
const ALREADY_HANDLED = "This pledge was already accepted or declined.";

/**
 * Turns a waiting pledge into a contributor of the member whose link it came
 * through, or returns why not. If the phone is already on the list, changes that
 * person's pledge instead; they stay with the member they have.
 *
 * `seen` is the pledge they had on screen, or null if they were not on the list.
 * If that changed since, nothing is saved, so nobody replaces an amount they
 * haven't seen.
 */
export async function acceptPledge(
  slug: string,
  requestId: string,
  seen: number | null,
): Promise<{ error: string } | undefined> {
  const { session, event, scope } = await requireContributorEditor(slug);
  const id = requireId(requestId, "pledge");
  if (seen !== null && !Number.isInteger(seen)) throw new Error("Invalid pledge amount");

  let refused: string | undefined;
  try {
    await prisma.$transaction(async (tx) => {
      const waiting = { ...pledgesIn(event.id, scope), id, status: "WAITING" as const };
      const request = await tx.pledgeRequest.findFirst({
        where: waiting,
        select: { name: true, phone: true, amount: true, link: { select: { userId: true } } },
      });
      // Claim it first, so two clicks can't both accept it.
      const claimed = await tx.pledgeRequest.updateMany({
        where: waiting,
        data: { status: "ACCEPTED", decidedAt: new Date(), decidedById: session.userId },
      });
      if (!request || claimed.count === 0) throw new Refused(ALREADY_HANDLED);

      const { name, phone, amount, link } = request;
      if (seen === null) {
        await tx.contributor.create({
          data: {
            eventId: event.id,
            name,
            phone,
            pledgeAmount: amount,
            createdById: session.userId,
            collectorId: link.userId,
          },
        });
        return;
      }
      const updated = await tx.contributor.updateMany({
        where: { ...contributorsIn(event.id, scope), phone, pledgeAmount: seen },
        data: { pledgeAmount: amount },
      });
      if (updated.count === 0) throw new Refused("Their pledge on the list just changed. Check the amounts and try again.");
    });
  } catch (error) {
    if (error instanceof Refused) refused = error.message;
    // The database decides, so a person can't be added twice at the same moment.
    else if (isDuplicate(error)) refused = "This number is already in the event, so it can't be added again.";
    else throw error;
  }

  // Also when refused: what was on screen is out of date.
  revalidateContributorPages(slug);
  return refused ? { error: refused } : undefined;
}

/** Declines a waiting pledge. The person who sent it isn't told. */
export async function declinePledge(slug: string, requestId: string): Promise<{ error: string } | undefined> {
  const { session, event, scope } = await requireContributorEditor(slug);
  const declined = await prisma.pledgeRequest.updateMany({
    where: { ...pledgesIn(event.id, scope), id: requireId(requestId, "pledge"), status: "WAITING" },
    data: { status: "DECLINED", decidedAt: new Date(), decidedById: session.userId },
  });
  revalidateContributorPages(slug);
  return declined.count === 0 ? { error: ALREADY_HANDLED } : undefined;
}
