-- CreateTable
CREATE TABLE "Import" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "importedById" TEXT,
    "added" INTEGER NOT NULL,
    "filled" INTEGER NOT NULL,
    "left" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Import_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Import_eventId_createdAt_idx" ON "Import"("eventId", "createdAt");

-- AddForeignKey
ALTER TABLE "Import" ADD CONSTRAINT "Import_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Import" ADD CONSTRAINT "Import_importedById_fkey" FOREIGN KEY ("importedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
