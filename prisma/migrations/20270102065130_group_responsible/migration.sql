-- AlterTable
ALTER TABLE "Group" ADD COLUMN     "responsibleId" TEXT;

-- AddForeignKey
ALTER TABLE "Group" ADD CONSTRAINT "Group_responsibleId_fkey" FOREIGN KEY ("responsibleId") REFERENCES "Contributor"("id") ON DELETE SET NULL ON UPDATE CASCADE;
