import { contributorsIn, onList, type ContributorScope, type PeopleList, type PeopleScope } from "@/lib/contributor-access";
import { Prisma } from "@/lib/generated/prisma/client";

// Payment.completesPledge marks the payment with which someone's pledge was
// fully paid, so that lists can show it without adding up every payment.

/**
 * Makes other changes to this contributor's payments and pledge wait until the
 * transaction ends, so that two changes at once can't both mark from old
 * amounts. False if the event has no such contributor.
 */
async function lockContributor(tx: Prisma.TransactionClient, eventId: string, contributorId: string) {
  const found = await tx.$queryRaw<unknown[]>`
    SELECT 1 FROM "Contributor" WHERE "id" = ${contributorId} AND "eventId" = ${eventId} FOR UPDATE`;
  return found.length > 0;
}

/**
 * Marks the payment that completed the pledge and unmarks any other. Call it in
 * the same transaction as every change to a payment or a pledge: voiding a
 * payment or raising the pledge can leave none, or move the mark. Without
 * contributors it does the whole event.
 */
export async function markCompletingPayments(tx: Prisma.TransactionClient, eventId: string, contributorIds?: string[]) {
  const person = contributorIds ? Prisma.sql`AND p."contributorId" = ANY(${contributorIds})` : Prisma.empty;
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

/**
 * Runs a change to one contributor's pledge or payments with everything that
 * goes with it: others wait, and the completing payment is marked again.
 * `movedTo` is the page they are on now, if the change made a guest a contributor
 * or the other way round. Null, without changing anything, if the event has no
 * such contributor or `scope`, whom the member may do this for, leaves them out.
 */
export async function changeContributions<T>(
  tx: Prisma.TransactionClient,
  eventId: string,
  scope: ContributorScope | PeopleScope,
  contributorId: string,
  change: () => Promise<T>,
): Promise<{ changed: T; movedTo?: PeopleList } | null> {
  if (!(await lockContributor(tx, eventId, contributorId))) return null;
  // After the lock, so what was checked is what is changed.
  const inScope = { AND: [{ id: contributorId }, contributorsIn(eventId, scope)] };
  if ((await tx.contributor.count({ where: inScope })) === 0) return null;
  const isContributor = async () =>
    (await tx.contributor.count({ where: { AND: [{ id: contributorId, eventId }, onList("contributors")] } })) > 0;
  const before = await isContributor();
  const changed = await change();
  await markCompletingPayments(tx, eventId, [contributorId]);
  const after = await isContributor();
  return { changed, ...(before !== after && { movedTo: after ? "contributors" : "guests" }) };
}
