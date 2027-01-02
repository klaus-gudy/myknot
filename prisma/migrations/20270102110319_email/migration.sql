-- AlterEnum
ALTER TYPE "MessageChannel" ADD VALUE 'EMAIL';

-- AlterTable
ALTER TABLE "Contributor" ADD COLUMN     "email" TEXT;

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "emailLimit" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "subject" TEXT;

-- AlterTable
ALTER TABLE "MessageText" ADD COLUMN     "subject" TEXT;
