-- AlterTable
ALTER TABLE "Contributor" ADD COLUMN     "collectorId" TEXT;

-- CreateIndex
CREATE INDEX "Contributor_eventId_collectorId_idx" ON "Contributor"("eventId", "collectorId");

-- AddForeignKey
ALTER TABLE "Contributor" ADD CONSTRAINT "Contributor_collectorId_fkey" FOREIGN KEY ("collectorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Existing events get the new default permissions. Only roles that still have
-- exactly their old defaults, in any order, so nobody's own choice is changed.
UPDATE "Role" SET "permissions" = ARRAY['event.view','event.settings','members.invite','members.manage','roles.manage','tasks.manage','contributions.collect','contributions.view','contributions.record','budget.manage']
WHERE "name" = 'Chairperson'
  AND "permissions" @> ARRAY['event.view','event.settings','members.invite','members.manage','roles.manage','tasks.manage','contributions.view','contributions.record','budget.manage']
  AND "permissions" <@ ARRAY['event.view','event.settings','members.invite','members.manage','roles.manage','tasks.manage','contributions.view','contributions.record','budget.manage'];

UPDATE "Role" SET "permissions" = ARRAY['event.view','contributions.collect','contributions.view','contributions.record','budget.manage']
WHERE "name" = 'Treasurer'
  AND "permissions" @> ARRAY['event.view','contributions.view','contributions.record','budget.manage']
  AND "permissions" <@ ARRAY['event.view','contributions.view','contributions.record','budget.manage'];

-- Committee members now see only their own people, not everyone's.
UPDATE "Role" SET "permissions" = ARRAY['event.view','tasks.manage','contributions.collect']
WHERE "name" = 'Committee'
  AND "permissions" @> ARRAY['event.view','tasks.manage','contributions.view']
  AND "permissions" <@ ARRAY['event.view','tasks.manage','contributions.view'];
