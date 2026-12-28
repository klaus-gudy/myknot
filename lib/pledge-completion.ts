import { Prisma } from "@/lib/generated/prisma/client";

// Payment.completesPledge marks the payment with which someone's pledge was
// fully paid, so that lists can show it without adding up every payment.

/**
 * Makes other changes to this contributor's payments and pledge wait until the
 * transaction ends. Call it before changing a payment, so that two changes at
 * once can't both mark from old amounts. False if the event has no such contributor.
 */
export async function lockContributor(tx: Prisma.TransactionClient, eventId: string, contributorId: string) {
  const found = await tx.$queryRaw<unknown[]>`
    SELECT 1 FROM "Contributor" WHERE "id" = ${contributorId} AND "eventId" = ${eventId} FOR UPDATE`;
  return found.length > 0;
}

/**
 * Marks the payment that completed the pledge and unmarks any other. Call it in
 * the same transaction as every change to a payment or a pledge: voiding a
 * payment or raising the pledge can leave none, or move the mark. Without a
 * contributor it does the whole event.
 */
export async function markCompletingPayments(tx: Prisma.TransactionClient, eventId: string, contributorId?: string) {
  const person = contributorId === undefined ? Prisma.empty : Prisma.sql`AND p."contributorId" = ${contributorId}`;
  await tx.$executeRaw`
    WITH step AS (
      SELECT p."id", p."amount", p."voidedAt", c."pledgeAmount",
        SUM(p."amount") FILTER (WHERE p."voidedAt" IS NULL)
          OVER (PARTITION BY p."contributorId" ORDER BY p."createdAt", p."id") AS "paidSoFar"
      FROM "Payment" p JOIN "Contributor" c ON c."id" = p."contributorId"
      WHERE p."eventId" = ${eventId} ${person}
    ), marked AS (
      SELECT "id",
        "voidedAt" IS NULL AND "pledgeAmount" > 0
          AND "paidSoFar" >= "pledgeAmount" AND "paidSoFar" - "amount" < "pledgeAmount" AS "completes"
      FROM step
    )
    UPDATE "Payment" SET "completesPledge" = marked."completes"
    FROM marked WHERE "Payment"."id" = marked."id" AND "Payment"."completesPledge" <> marked."completes"`;
}
