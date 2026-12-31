-- AlterTable
ALTER TABLE "Contributor" ADD COLUMN     "groupId" TEXT,
ADD COLUMN     "inactiveAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "Group" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Group_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Group_eventId_name_key" ON "Group"("eventId", "name");

-- CreateIndex
CREATE INDEX "Contributor_groupId_idx" ON "Contributor"("groupId");

-- AddForeignKey
ALTER TABLE "Contributor" ADD CONSTRAINT "Contributor_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Group" ADD CONSTRAINT "Group_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;
