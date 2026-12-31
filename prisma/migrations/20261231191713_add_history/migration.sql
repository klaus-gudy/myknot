-- CreateTable
CREATE TABLE "Activity" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "actorId" TEXT,
    "kind" TEXT NOT NULL,
    "subject" TEXT,
    "contributorId" TEXT,
    "changes" JSONB NOT NULL DEFAULT '[]',
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Activity_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Activity_eventId_createdAt_idx" ON "Activity"("eventId", "createdAt");

-- CreateIndex
CREATE INDEX "Activity_contributorId_createdAt_idx" ON "Activity"("contributorId", "createdAt");

-- AddForeignKey
ALTER TABLE "Activity" ADD CONSTRAINT "Activity_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Activity" ADD CONSTRAINT "Activity_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Activity" ADD CONSTRAINT "Activity_contributorId_fkey" FOREIGN KEY ("contributorId") REFERENCES "Contributor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- The pledges already sent through links are the start of each person's pledge history.
INSERT INTO "Activity" ("id", "eventId", "kind", "subject", "contributorId", "changes", "createdAt")
SELECT 'link_' || r."id", r."eventId", 'pledge_by_link', c."name", c."id",
  CASE WHEN r."name" = c."name" THEN jsonb_build_array(jsonb_build_object('what', 'Pledge', 'after', r."amount"))
    ELSE jsonb_build_array(jsonb_build_object('what', 'Pledge', 'after', r."amount"), jsonb_build_object('what', 'Name typed', 'after', r."name"))
  END, r."createdAt"
FROM "PledgeRequest" r JOIN "Contributor" c ON c."id" = r."contributorId";
