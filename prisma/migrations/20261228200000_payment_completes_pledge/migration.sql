-- Marks the payment with which someone's pledge was fully paid.
ALTER TABLE "Payment" ADD COLUMN "completesPledge" BOOLEAN NOT NULL DEFAULT false;

-- Payments from before: the one that took what the person had paid to their pledge.
UPDATE "Payment" SET "completesPledge" = true
FROM (
  SELECT p."id", p."amount", p."voidedAt", c."pledgeAmount",
    SUM(p."amount") FILTER (WHERE p."voidedAt" IS NULL)
      OVER (PARTITION BY p."contributorId" ORDER BY p."createdAt", p."id") AS "paidSoFar"
  FROM "Payment" p JOIN "Contributor" c ON c."id" = p."contributorId"
) AS step
WHERE "Payment"."id" = step."id"
  AND step."voidedAt" IS NULL
  AND step."pledgeAmount" > 0
  AND step."paidSoFar" >= step."pledgeAmount"
  AND step."paidSoFar" - step."amount" < step."pledgeAmount";
