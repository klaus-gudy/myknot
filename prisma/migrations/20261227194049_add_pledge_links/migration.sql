-- CreateEnum
CREATE TYPE "PledgeRequestStatus" AS ENUM ('WAITING', 'ACCEPTED', 'DECLINED');

-- CreateTable
CREATE TABLE "PledgeLink" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "offAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PledgeLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PledgeRequest" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "linkId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "status" "PledgeRequestStatus" NOT NULL DEFAULT 'WAITING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMP(3),
    "decidedById" TEXT,

    CONSTRAINT "PledgeRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PledgeLink_code_key" ON "PledgeLink"("code");

-- CreateIndex
CREATE INDEX "PledgeLink_eventId_userId_idx" ON "PledgeLink"("eventId", "userId");

-- CreateIndex
CREATE INDEX "PledgeRequest_eventId_status_idx" ON "PledgeRequest"("eventId", "status");

-- CreateIndex
CREATE INDEX "PledgeRequest_linkId_status_idx" ON "PledgeRequest"("linkId", "status");

-- CreateIndex
CREATE INDEX "PledgeRequest_linkId_createdAt_idx" ON "PledgeRequest"("linkId", "createdAt");

-- AddForeignKey
ALTER TABLE "PledgeLink" ADD CONSTRAINT "PledgeLink_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PledgeLink" ADD CONSTRAINT "PledgeLink_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PledgeRequest" ADD CONSTRAINT "PledgeRequest_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PledgeRequest" ADD CONSTRAINT "PledgeRequest_linkId_fkey" FOREIGN KEY ("linkId") REFERENCES "PledgeLink"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PledgeRequest" ADD CONSTRAINT "PledgeRequest_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Prisma cannot express these rules.
CREATE UNIQUE INDEX "PledgeLink_one_working" ON "PledgeLink"("eventId", "userId") WHERE "offAt" IS NULL;
ALTER TABLE "PledgeRequest" ADD CONSTRAINT "PledgeRequest_amount_positive" CHECK ("amount" > 0);
