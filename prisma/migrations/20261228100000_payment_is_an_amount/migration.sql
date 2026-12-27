-- A payment is an amount, who recorded it and when. Nobody uses the day it
-- arrived, how, or its reference.
ALTER TABLE "Payment" DROP COLUMN "receivedOn", DROP COLUMN "method", DROP COLUMN "reference";
DROP TYPE "PaymentMethod";

-- The payments page lists an event's payments, latest first.
CREATE INDEX "Payment_eventId_createdAt_idx" ON "Payment"("eventId", "createdAt");
