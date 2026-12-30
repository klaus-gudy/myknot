-- CreateEnum
CREATE TYPE "MessageStatus" AS ENUM ('WAITING', 'SENDING', 'SENT', 'DELIVERED', 'FAILED', 'UNSURE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "MessageLanguage" AS ENUM ('SW', 'EN');

-- AlterTable
ALTER TABLE "Contributor" ADD COLUMN     "noRemindersAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "followUps" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "smsLimit" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "Message" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "contributorId" TEXT,
    "sentById" TEXT,
    "step" INTEGER NOT NULL,
    "language" "MessageLanguage" NOT NULL,
    "automatic" BOOLEAN NOT NULL DEFAULT false,
    "parts" INTEGER NOT NULL,
    "status" "MessageStatus" NOT NULL DEFAULT 'WAITING',
    "nextAt" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "problem" TEXT,
    "providerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "claimedAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),

    CONSTRAINT "Message_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Message_status_nextAt_idx" ON "Message"("status", "nextAt");

-- CreateIndex
CREATE INDEX "Message_eventId_status_idx" ON "Message"("eventId", "status");

-- CreateIndex
CREATE INDEX "Message_contributorId_idx" ON "Message"("contributorId");

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_contributorId_fkey" FOREIGN KEY ("contributorId") REFERENCES "Contributor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_sentById_fkey" FOREIGN KEY ("sentById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Nobody gets the same reminder twice. Prisma can't express a partial index.
CREATE UNIQUE INDEX "Message_contributorId_step_key" ON "Message"("contributorId", "step")
  WHERE "status" NOT IN ('FAILED', 'CANCELLED');
ALTER TABLE "Message" ADD CONSTRAINT "Message_step_check" CHECK ("step" BETWEEN 1 AND 3);
ALTER TABLE "Message" ADD CONSTRAINT "Message_parts_check" CHECK ("parts" > 0);
ALTER TABLE "Event" ADD CONSTRAINT "Event_smsLimit_check" CHECK ("smsLimit" >= 0);
