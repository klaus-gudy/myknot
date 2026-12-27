-- AlterTable
ALTER TABLE "Membership" ADD COLUMN     "extraPermissions" TEXT[] DEFAULT ARRAY[]::TEXT[];
