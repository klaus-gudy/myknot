-- A member can have several roles. Until now a membership pointed to exactly one.
CREATE UNIQUE INDEX "Role_id_eventId_key" ON "Role"("id", "eventId");
CREATE UNIQUE INDEX "Membership_id_eventId_key" ON "Membership"("id", "eventId");

CREATE TABLE "MembershipRole" (
    "membershipId" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,

    CONSTRAINT "MembershipRole_pkey" PRIMARY KEY ("membershipId","roleId")
);
CREATE INDEX "MembershipRole_roleId_idx" ON "MembershipRole"("roleId");
ALTER TABLE "MembershipRole" ADD CONSTRAINT "MembershipRole_membershipId_eventId_fkey" FOREIGN KEY ("membershipId", "eventId") REFERENCES "Membership"("id", "eventId") ON DELETE CASCADE ON UPDATE CASCADE;
-- Checked at the end of a transaction: deleting an event deletes its roles before its members.
ALTER TABLE "MembershipRole" ADD CONSTRAINT "MembershipRole_roleId_eventId_fkey" FOREIGN KEY ("roleId", "eventId") REFERENCES "Role"("id", "eventId") ON DELETE NO ACTION ON UPDATE CASCADE DEFERRABLE INITIALLY DEFERRED;

-- Everyone keeps the role they have, including people who left.
INSERT INTO "MembershipRole" ("membershipId", "roleId", "eventId")
SELECT "id", "roleId", "eventId" FROM "Membership";

ALTER TABLE "Membership" DROP CONSTRAINT "Membership_roleId_fkey";
DROP INDEX "Membership_roleId_idx";
ALTER TABLE "Membership" DROP COLUMN "roleId";

-- Seeing roles becomes a permission. Whoever may change them may see them.
UPDATE "Role" SET "permissions" = array_append("permissions", 'roles.view')
WHERE 'roles.manage' = ANY("permissions") AND NOT 'roles.view' = ANY("permissions");
UPDATE "Membership" SET "extraPermissions" = array_append("extraPermissions", 'roles.view')
WHERE 'roles.manage' = ANY("extraPermissions") AND NOT 'roles.view' = ANY("extraPermissions");
