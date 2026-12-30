-- CreateEnum
CREATE TYPE "MessageChannel" AS ENUM ('SMS');

-- AlterTable
ALTER TABLE "Contributor" ADD COLUMN     "language" "MessageLanguage";

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "bankDetails" TEXT,
ADD COLUMN     "brideName" TEXT,
ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "committeeName" TEXT,
ADD COLUMN     "contributionDeadline" DATE,
ADD COLUMN     "groomName" TEXT,
ADD COLUMN     "language" "MessageLanguage" NOT NULL DEFAULT 'SW',
ADD COLUMN     "paymentInstructions" TEXT,
ADD COLUMN     "paymentPhone" TEXT,
ADD COLUMN     "target" INTEGER,
ADD COLUMN     "venue" TEXT,
ADD COLUMN     "weddingDate" DATE,
ADD COLUMN     "weddingTime" TEXT;

-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "channel" "MessageChannel" NOT NULL DEFAULT 'SMS',
ADD COLUMN     "isTest" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "occasion" TEXT,
ADD COLUMN     "paymentId" TEXT,
ADD COLUMN     "templateKey" TEXT,
ADD COLUMN     "templateVersion" INTEGER,
ADD COLUMN     "text" TEXT,
ADD COLUMN     "trigger" TEXT,
ALTER COLUMN "step" DROP NOT NULL;

-- Reminders that were already in the queue.
UPDATE "Message" SET "templateKey" = CASE "step"
  WHEN 1 THEN 'contribution_invitation' WHEN 2 THEN 'invitation_follow_up' ELSE 'invitation_last_reminder' END;
ALTER TABLE "Message" ALTER COLUMN "templateKey" SET NOT NULL;

-- CreateTable
CREATE TABLE "MessageTemplate" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT,
    "category" TEXT,
    "audience" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MessageTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MessageText" (
    "id" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "channel" "MessageChannel" NOT NULL DEFAULT 'SMS',
    "language" "MessageLanguage" NOT NULL,
    "version" INTEGER NOT NULL,
    "body" TEXT,
    "editedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MessageText_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MessageRule" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "days" INTEGER NOT NULL DEFAULT 0,
    "templateKey" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MessageRule_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MessageTemplate_eventId_key_key" ON "MessageTemplate"("eventId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "MessageText_templateId_channel_language_version_key" ON "MessageText"("templateId", "channel", "language", "version");

-- CreateIndex
CREATE UNIQUE INDEX "MessageRule_eventId_trigger_days_templateKey_key" ON "MessageRule"("eventId", "trigger", "days", "templateKey");

-- CreateIndex
CREATE UNIQUE INDEX "Message_eventId_occasion_key" ON "Message"("eventId", "occasion");

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageTemplate" ADD CONSTRAINT "MessageTemplate_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageText" ADD CONSTRAINT "MessageText_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "MessageTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageText" ADD CONSTRAINT "MessageText_editedById_fkey" FOREIGN KEY ("editedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageRule" ADD CONSTRAINT "MessageRule_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "Event" ADD CONSTRAINT "Event_target_check" CHECK ("target" > 0);
ALTER TABLE "MessageText" ADD CONSTRAINT "MessageText_version_check" CHECK ("version" > 0);
ALTER TABLE "MessageRule" ADD CONSTRAINT "MessageRule_days_check" CHECK ("days" BETWEEN -365 AND 365);
