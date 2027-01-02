-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "goalShare" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Membership" ADD COLUMN     "noticesSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- What was already reached is no news.
UPDATE "Event" e SET "goalShare" = LEAST(100, paid."amount" * 4 / e."target" * 25)
FROM (SELECT "eventId", SUM("amount") AS "amount" FROM "Payment" WHERE "voidedAt" IS NULL GROUP BY "eventId") paid
WHERE paid."eventId" = e."id" AND e."target" > 0;
