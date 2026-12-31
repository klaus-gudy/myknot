"use server";

import { revalidatePath } from "next/cache";
import { requireId, requirePermission } from "@/lib/action-context";
import { formatTime } from "@/lib/dates";
import { Prisma } from "@/lib/generated/prisma/client";
import { differences, record } from "@/lib/history";
import { AMOUNT_ERROR, formatAmount, parseAmount } from "@/lib/money";
import { reasonError } from "@/lib/payments";
import { prisma } from "@/lib/prisma";
import type { VoidFormState } from "@/app/actions/payments";

const MAX_NAME = 80;
const MAX_NOTE = 120;

const ITEM_GONE = "This item is no longer in the budget. Someone may have deleted it.";

const budgetChanged = (slug: string) => revalidatePath(`/e/${slug}/budget`, "layout");
const failedWith = (error: unknown, code: string) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;

/** What someone typed in one line, without spare spaces. */
const line = (formData: FormData, name: string) => String(formData.get(name) ?? "").trim().replace(/\s+/g, " ");

export type ItemFormState =
  | { status: "error"; name: string; planned: string; nameError?: string; plannedError?: string; formError?: string }
  | { status: "saved" }
  | undefined;

/** Checks the form, then saves it with `save`, which returns false if the item is gone. */
async function saveItem(
  slug: string,
  formData: FormData,
  save: (item: { name: string; planned: number }) => Promise<boolean>,
): Promise<ItemFormState> {
  const name = line(formData, "name");
  const typed = line(formData, "planned");
  const planned = parseAmount(typed);
  const failed = (errors: { nameError?: string; plannedError?: string; formError?: string }): ItemFormState => ({
    status: "error",
    name,
    planned: typed,
    ...errors,
  });
  const nameError = !name ? "Enter a name." : name.length > MAX_NAME ? `Keep it under ${MAX_NAME} characters.` : undefined;
  if (nameError || !planned) return failed({ nameError, plannedError: planned ? undefined : AMOUNT_ERROR });

  try {
    if (!(await save({ name, planned }))) return failed({ formError: ITEM_GONE });
  } catch (error) {
    if (!failedWith(error, "P2002")) throw error;
    return failed({ nameError: "The budget already has an item with this name." });
  }
  budgetChanged(slug);
  return { status: "saved" };
}

export async function createBudgetItem(slug: string, _state: ItemFormState, formData: FormData): Promise<ItemFormState> {
  const { session, event } = await requirePermission(slug, "manage_budget", "change the budget");
  return saveItem(slug, formData, (item) =>
    prisma.$transaction(async (tx) => {
      await tx.budgetItem.create({ data: { ...item, eventId: event.id } });
      await record(tx, {
        eventId: event.id,
        actorId: session.userId,
        kind: "item_added",
        subject: item.name,
        changes: [{ what: "Planned", after: item.planned }],
      });
      return true;
    }),
  );
}

export async function updateBudgetItem(
  slug: string,
  itemId: string,
  _state: ItemFormState,
  formData: FormData,
): Promise<ItemFormState> {
  const { session, event } = await requirePermission(slug, "manage_budget", "change the budget");
  const where = { id: requireId(itemId, "item"), eventId: event.id };
  return saveItem(slug, formData, (item) =>
    prisma.$transaction(async (tx) => {
      const before = await tx.budgetItem.findFirst({ where });
      const { count } = await tx.budgetItem.updateMany({ where, data: item });
      if (!before || count === 0) return false;
      const changes = differences([
        { what: "Name", before: before.name, after: item.name },
        { what: "Planned", before: before.planned, after: item.planned },
      ]);
      if (changes.length > 0) {
        await record(tx, { eventId: event.id, actorId: session.userId, kind: "item_changed", subject: item.name, changes });
      }
      return true;
    }),
  );
}

/** Deletes an item nothing was ever recorded for. Returns why not, or nothing when it is gone. */
export async function deleteBudgetItem(slug: string, itemId: string): Promise<{ error: string } | undefined> {
  const { session, event } = await requirePermission(slug, "manage_budget", "change the budget");
  const where = { id: requireId(itemId, "item"), eventId: event.id };
  try {
    await prisma.$transaction(async (tx) => {
      const item = await tx.budgetItem.findFirst({ where });
      const { count } = await tx.budgetItem.deleteMany({ where });
      if (!item || count === 0) return;
      await record(tx, {
        eventId: event.id,
        actorId: session.userId,
        kind: "item_deleted",
        subject: item.name,
        changes: [{ what: "Planned", before: item.planned }],
      });
    });
  } catch (error) {
    if (!failedWith(error, "P2003")) throw error;
    return { error: "Spending was recorded for this item, so it has to stay." };
  }
  budgetChanged(slug);
}

export type ExpenseFormState =
  | {
      status: "error";
      itemId: string;
      amount: string;
      note: string;
      itemError?: string;
      amountError?: string;
      noteError?: string;
      formError?: string;
    }
  | { status: "saved" }
  | undefined;

/**
 * Records money spent on an item, now. `submissionId` is made when the form
 * opens: sending the same form again saves nothing new.
 */
export async function recordExpense(
  slug: string,
  submissionId: string,
  _state: ExpenseFormState,
  formData: FormData,
): Promise<ExpenseFormState> {
  const { session, event } = await requirePermission(slug, "record_spending", "record spending");
  const submission = { eventId: event.id, submissionId: requireId(submissionId, "submission") };

  const itemId = line(formData, "itemId");
  const typed = line(formData, "amount");
  const note = line(formData, "note");
  const amount = parseAmount(typed);
  const failed = (errors: Partial<Extract<ExpenseFormState, { status: "error" }>>): ExpenseFormState => ({
    ...errors,
    status: "error",
    itemId,
    amount: typed,
    note,
  });
  const itemError = itemId ? undefined : "Choose what it was spent on.";
  const noteError = note.length > MAX_NOTE ? `Keep it under ${MAX_NOTE} characters.` : undefined;
  if (itemError || noteError || !amount) {
    return failed({ itemError, noteError, amountError: amount ? undefined : AMOUNT_ERROR });
  }

  // The item has to be this event's own.
  if (!(await prisma.budgetItem.findFirst({ where: { id: itemId, eventId: event.id }, select: { id: true } }))) {
    return failed({ formError: ITEM_GONE });
  }
  try {
    await prisma.$transaction(async (tx) => {
      const { item } = await tx.expense.create({
        data: { ...submission, itemId, amount, note: note || null, recordedById: session.userId },
        select: { item: { select: { name: true } } },
      });
      await record(tx, {
        eventId: event.id,
        actorId: session.userId,
        kind: "spending_recorded",
        subject: item.name,
        changes: differences([{ what: "Amount", after: amount }, { what: "For", after: note }]),
      });
    });
  } catch (error) {
    if (failedWith(error, "P2003")) return failed({ formError: ITEM_GONE });
    if (!failedWith(error, "P2002")) throw error;

    // This form was saved before. If it was changed since, saying "saved" would be wrong.
    const saved = await prisma.expense.findUniqueOrThrow({ where: { eventId_submissionId: submission } });
    if (saved.voidedAt || saved.itemId !== itemId || saved.amount !== amount || saved.note !== (note || null)) {
      return failed({
        formError: `This form already recorded ${formatAmount(saved.amount)} on ${formatTime(saved.createdAt)}. Close it and check the spending before recording more.`,
      });
    }
  }
  budgetChanged(slug);
  return { status: "saved" };
}

/** Marks wrong spending as not counting. Final, like voiding a payment. */
export async function voidExpense(
  slug: string,
  expenseId: string,
  _state: VoidFormState,
  formData: FormData,
): Promise<VoidFormState> {
  const { session, event } = await requirePermission(slug, "void_spending", "void spending");
  const expense = { id: requireId(expenseId, "expense"), eventId: event.id };
  const reason = String(formData.get("reason") ?? "").trim();
  const wrongReason = reasonError(reason);
  if (wrongReason) return { status: "error", reason, reasonError: wrongReason };

  // Only spending that still counts matches, so two people can't both void it.
  const count = await prisma.$transaction(async (tx) => {
    const { count } = await tx.expense.updateMany({
      where: { ...expense, voidedAt: null },
      data: { voidedAt: new Date(), voidedById: session.userId, voidReason: reason },
    });
    if (count > 0) {
      const { amount, item } = await tx.expense.findFirstOrThrow({ where: expense, include: { item: true } });
      await record(tx, {
        eventId: event.id,
        actorId: session.userId,
        kind: "spending_voided",
        subject: item.name,
        changes: [{ what: "Amount", before: amount }],
        reason,
      });
    }
    return count;
  });
  budgetChanged(slug);
  if (count > 0) return { status: "saved" };
  const exists = await prisma.expense.count({ where: expense });
  return {
    status: "error",
    reason,
    formError: exists ? "This was already voided. The first reason was kept." : "This spending could not be found.",
  };
}
