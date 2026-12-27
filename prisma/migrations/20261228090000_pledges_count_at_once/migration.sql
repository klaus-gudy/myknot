-- A pledge sent through a link now counts at once. What was sent stays as a
-- history that points to the contributor it was for.
ALTER TABLE "PledgeRequest" ADD COLUMN "contributorId" TEXT;

-- Accept everything still waiting. The first pledge from a phone decides the
-- name and the member. People already on the list keep theirs.
INSERT INTO "Contributor" ("id", "eventId", "name", "phone", "pledgeAmount", "collectorId", "createdAt", "updatedAt")
SELECT DISTINCT ON (r."eventId", r."phone")
  r."id", r."eventId", r."name", r."phone", r."amount", l."userId", r."createdAt", CURRENT_TIMESTAMP
FROM "PledgeRequest" r JOIN "PledgeLink" l ON l."id" = r."linkId"
WHERE r."status" = 'WAITING'
ORDER BY r."eventId", r."phone", r."createdAt", r."id"
ON CONFLICT ("eventId", "phone") DO NOTHING;

-- The last one decides the amount.
UPDATE "Contributor" c SET "pledgeAmount" = last."amount", "updatedAt" = CURRENT_TIMESTAMP
FROM (
  SELECT DISTINCT ON ("eventId", "phone") "eventId", "phone", "amount"
  FROM "PledgeRequest" WHERE "status" = 'WAITING'
  ORDER BY "eventId", "phone", "createdAt" DESC, "id" DESC
) last
WHERE c."eventId" = last."eventId" AND c."phone" = last."phone";

-- Declined pledges stay without a contributor: they never counted.
UPDATE "PledgeRequest" r SET "contributorId" = c."id"
FROM "Contributor" c
WHERE r."status" <> 'DECLINED' AND c."eventId" = r."eventId" AND c."phone" = r."phone";

ALTER TABLE "PledgeRequest" DROP CONSTRAINT "PledgeRequest_decidedById_fkey";
DROP INDEX "PledgeRequest_eventId_status_idx";
DROP INDEX "PledgeRequest_linkId_status_idx";
ALTER TABLE "PledgeRequest" DROP COLUMN "status", DROP COLUMN "decidedAt", DROP COLUMN "decidedById";
DROP TYPE "PledgeRequestStatus";

CREATE INDEX "PledgeRequest_eventId_idx" ON "PledgeRequest"("eventId");
CREATE INDEX "PledgeRequest_contributorId_idx" ON "PledgeRequest"("contributorId");
ALTER TABLE "PledgeRequest" ADD CONSTRAINT "PledgeRequest_contributorId_fkey" FOREIGN KEY ("contributorId") REFERENCES "Contributor"("id") ON DELETE SET NULL ON UPDATE CASCADE;
