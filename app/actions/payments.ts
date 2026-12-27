"use server";

import { requireId, requireRecorder, revalidateContributorPages } from "@/lib/action-context";
import { pageOfContributors } from "@/lib/contributors";
import { formatTime } from "@/lib/dates";
import { Prisma } from "@/lib/generated/prisma/client";
import { cleanSearch } from "@/lib/list-params";
import { AMOUNT_ERROR, formatAmount, parseAmount } from "@/lib/money";
import { pledgeStanding } from "@/lib/payment-list";
import { formatPhone } from "@/lib/phone";
import { prisma } from "@/lib/prisma";

export type PaymentFormState =
  | { status: "error"; amount: string; amountError?: string; formError?: string }
  | { status: "saved" }
  | undefined;

/** Someone a payment can be recorded for. `standing` is where their pledge stands, in words. */
export type Payer = { id: string; name: string; phone: string | null; standing: string; owed: number };
export type FoundPayers = { people: Payer[]; matches: number };

const SHOWN_PAYERS = 8;

/** Finds whom a payment came from. Without a search, the people added last. Only for those who may record. */
export async function searchPayers(slug: string, search: string): Promise<FoundPayers> {
  const { event } = await requireRecorder(slug);
  if (typeof search !== "string") throw new Error("Invalid search");
  const { contributors, matches } = await pageOfContributors(event.id, "everyone", {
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
  const { session, event } = await requireRecorder(slug);
  const contributor = { id: requireId(contributorId, "contributor"), eventId: event.id };
  const submission = { eventId: event.id, submissionId: requireId(submissionId, "submission") };

  const typed = String(formData.get("amount") ?? "").trim();
  const amount = parseAmount(typed);
  if (!amount) return { status: "error", amount: typed, amountError: AMOUNT_ERROR };
  const failed = (formError: string): PaymentFormState => ({ status: "error", amount: typed, formError });

  if (!(await prisma.contributor.findFirst({ where: contributor, select: { id: true } }))) {
    return failed(CONTRIBUTOR_GONE);
  }

  try {
    await prisma.payment.create({
      data: { ...submission, amount, contributorId: contributor.id, recordedById: session.userId },
    });
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError)) throw error;
    // Deleted between the check above and saving.
    if (error.code === "P2003") return failed(CONTRIBUTOR_GONE);
    if (error.code !== "P2002") throw error;

    // This form was saved before. If it was changed since, saying "saved" would be wrong.
    const saved = await prisma.payment.findUniqueOrThrow({ where: { eventId_submissionId: submission } });
    if (saved.voidedAt || saved.contributorId !== contributor.id || saved.amount !== amount) {
      return failed(
        `This form already recorded ${formatAmount(saved.amount)} on ${formatTime(saved.createdAt)}. Close it and check the payments before recording another.`,
      );
    }
  }

  revalidateContributorPages(slug, contributor.id);
  return { status: "saved" };
}

export type VoidFormState =
  | { status: "error"; reason: string; reasonError?: string; formError?: string }
  | { status: "saved" }
  | undefined;

const MAX_REASON = 200;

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
  const { session, event } = await requireRecorder(slug);
  const payment = { id: requireId(paymentId, "payment"), eventId: event.id };

  const reason = String(formData.get("reason") ?? "").trim();
  if (reason.length < 3 || reason.length > MAX_REASON) {
    return { status: "error", reason, reasonError: `Enter a reason between 3 and ${MAX_REASON} characters.` };
  }

  // Only a payment that still counts matches, so two people can't both void it.
  const voided = await prisma.payment.updateMany({
    where: { ...payment, voidedAt: null },
    data: { voidedAt: new Date(), voidedById: session.userId, voidReason: reason },
  });
  const found = await prisma.payment.findFirst({ where: payment, select: { contributorId: true } });
  if (!found) return { status: "error", reason, formError: "This payment could not be found." };

  revalidateContributorPages(slug, found.contributorId);
  if (voided.count === 0) {
    return { status: "error", reason, formError: "This payment was already voided. The first reason was kept." };
  }
  return { status: "saved" };
}
