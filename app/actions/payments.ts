"use server";

import { contributionsChanged, requireId, requireMember, requirePeople } from "@/lib/action-context";
import { contributorsIn, payablePeople, voidablePayments, type PeopleList } from "@/lib/contributor-access";
import { pageOfContributors } from "@/lib/contributors";
import { formatTime } from "@/lib/dates";
import { Prisma } from "@/lib/generated/prisma/client";
import { record } from "@/lib/history";
import { paymentRecorded, paymentVoided } from "@/lib/messages/occasions";
import { announceGoal } from "@/lib/goal";
import { cleanSearch } from "@/lib/list-params";
import { AMOUNT_ERROR, formatAmount, parseAmount } from "@/lib/money";
import { pledgeStanding } from "@/lib/payment-list";
import { reasonError } from "@/lib/payments";
import { formatPhone } from "@/lib/phone";
import { changeContributions } from "@/lib/pledge-completion";
import { prisma } from "@/lib/prisma";

const requireRecorder = (slug: string) => requirePeople(slug, payablePeople, "record payments");

export type PaymentFormState =
  | { status: "error"; amount: string; amountError?: string; formError?: string }
  | { status: "saved"; movedTo?: PeopleList }
  | undefined;

/** Someone a payment can be recorded for. `standing` is where their pledge stands, in words. */
export type Payer = { id: string; name: string; phone: string | null; standing: string; owed: number };
export type FoundPayers = { people: Payer[]; matches: number };

const SHOWN_PAYERS = 8;

/** Finds whom a payment came from. Without a search, the people added last. Only those the member may record for. */
export async function searchPayers(slug: string, search: string): Promise<FoundPayers> {
  const { event, people: payable } = await requireRecorder(slug);
  if (typeof search !== "string") throw new Error("Invalid search");
  const { contributors, matches } = await pageOfContributors(event.id, payable, {
    search: cleanSearch(search),
    page: 1,
    pageSize: SHOWN_PAYERS,
  });
  const people = contributors.map((c) => ({
    id: c.id,
    name: c.name,
    phone: c.phone && formatPhone(c.phone),
    standing: pledgeStanding(c.pledgeAmount, c.paid),
    owed: c.owed,
  }));
  return { people, matches };
}

const CONTRIBUTOR_GONE = "This contributor is no longer on the list. Someone may have deleted them.";

/**
 * Records money received: only the amount is asked, and the time is now. `submissionId` is made when the form opens: sending
 * the same form again, after a double tap or a lost connection, saves nothing new.
 */
export async function recordPayment(
  slug: string,
  contributorId: string,
  submissionId: string,
  _state: PaymentFormState,
  formData: FormData,
): Promise<PaymentFormState> {
  const { session, event, people } = await requireRecorder(slug);
  const payerId = requireId(contributorId, "contributor");
  const submission = { eventId: event.id, submissionId: requireId(submissionId, "submission") };

  const typed = String(formData.get("amount") ?? "").trim();
  const amount = parseAmount(typed);
  if (!amount) return { status: "error", amount: typed, amountError: AMOUNT_ERROR };
  const failed = (formError: string): PaymentFormState => ({ status: "error", amount: typed, formError });

  let movedTo: PeopleList | undefined;
  try {
    const done = await prisma.$transaction((tx) =>
      changeContributions(tx, event.id, people, payerId, async () => {
        const { contributor } = await tx.payment.create({
          data: { ...submission, amount, contributorId: payerId, recordedById: session.userId },
          select: { contributor: { select: { name: true } } },
        });
        await record(tx, {
          eventId: event.id,
          actorId: session.userId,
          kind: "payment_recorded",
          subject: contributor.name,
          contributorId: payerId,
          changes: [{ what: "Amount", after: amount }],
        });
      }),
    );
    if (!done) return failed(CONTRIBUTOR_GONE);
    movedTo = done.movedTo;
    await paymentRecorded(event.id, submission.submissionId);
    await announceGoal(event.id);
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;

    // This form was saved before. If it was changed since, saying "saved" would be wrong.
    const saved = await prisma.payment.findUniqueOrThrow({ where: { eventId_submissionId: submission } });
    if (saved.voidedAt || saved.contributorId !== payerId || saved.amount !== amount) {
      return failed(
        `This form already recorded ${formatAmount(saved.amount)} on ${formatTime(saved.createdAt)}. Close it and check the payments before recording another.`,
      );
    }
  }

  contributionsChanged(event.id);
  return { status: "saved", movedTo };
}

export type VoidFormState =
  | { status: "error"; reason: string; reasonError?: string; formError?: string }
  | { status: "saved"; movedTo?: PeopleList }
  | undefined;

/**
 * Marks a wrong payment as not counting. The payment itself never changes, and
 * voiding is final: the first person's name and reason are kept.
 */
export async function voidPayment(
  slug: string,
  paymentId: string,
  _state: VoidFormState,
  formData: FormData,
): Promise<VoidFormState> {
  const { session, event, me } = await requireMember(slug);
  const scope = voidablePayments(me);
  if (!scope) throw new Error("Not allowed to void payments");
  const payment = { id: requireId(paymentId, "payment"), eventId: event.id };

  const reason = String(formData.get("reason") ?? "").trim();
  const wrongReason = reasonError(reason);
  if (wrongReason) return { status: "error", reason, reasonError: wrongReason };

  const found = await prisma.payment.findFirst({ where: { ...payment, contributor: contributorsIn(event.id, scope) }, select: { contributorId: true, amount: true, contributor: { select: { name: true } } } });
  if (!found) return { status: "error", reason, formError: "This payment could not be found." };
  const done = await prisma.$transaction((tx) =>
    changeContributions(tx, event.id, scope, found.contributorId, async () => {
      // Only a payment that still counts matches, so two people can't both void it.
      const { count } = await tx.payment.updateMany({
        where: { ...payment, voidedAt: null },
        data: { voidedAt: new Date(), voidedById: session.userId, voidReason: reason },
      });
      if (count > 0) {
        await record(tx, {
          eventId: event.id,
          actorId: session.userId,
          kind: "payment_voided",
          subject: found.contributor.name,
          contributorId: found.contributorId,
          changes: [{ what: "Amount", before: found.amount }],
          reason,
        });
      }
      return { count };
    }),
  );

  contributionsChanged(event.id);
  if (!done || done.changed.count === 0) {
    return { status: "error", reason, formError: "This payment was already voided. The first reason was kept." };
  }
  await paymentVoided(event.id, payment.id);
  return { status: "saved", movedTo: done.movedTo };
}
