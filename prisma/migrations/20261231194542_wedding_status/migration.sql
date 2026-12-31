-- CreateEnum
CREATE TYPE "EventStatus" AS ENUM ('COLLECTING', 'CLOSED', 'POSTPONED', 'CANCELLED', 'ARCHIVED');

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "contactName" TEXT,
ADD COLUMN     "contactPhone" TEXT,
ADD COLUMN     "description" TEXT,
ADD COLUMN     "location" TEXT,
ADD COLUMN     "paymentWays" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "status" "EventStatus" NOT NULL DEFAULT 'COLLECTING';

-- The status says it from now on.
UPDATE "Event" SET "status" = 'CANCELLED' WHERE "cancelledAt" IS NOT NULL;
ALTER TABLE "Event" DROP COLUMN "cancelledAt";
