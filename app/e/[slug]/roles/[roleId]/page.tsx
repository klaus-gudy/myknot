import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { EventLink } from "@/components/event/page-area";
import { PageHeading } from "@/components/event/page-heading";
import { PermissionList } from "@/components/permissions/permission-editor";
import { DeleteRoleDialog, RenameRoleDialog } from "@/components/permissions/role-dialogs";
import { RolePermissions } from "@/components/permissions/role-permissions";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireRoleView } from "@/lib/event-context";
import { onlyWayToManage } from "@/lib/member-roles";
import { PERMISSIONS, can, offeredPermissions } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { checkDelete, getRole } from "@/lib/roles";

// The page before stays until this one is ready: see components/event/page-area.tsx.
export const instant = false;

const EMPTY = "Members with only this role can see the event, and nothing more.";

export default async function RolePage({ params }: PageProps<"/e/[slug]/roles/[roleId]">) {
  const { slug, roleId } = await params;
  const { event, me, membership } = await requireRoleView(slug);
  const role = await getRole(event.id, roleId);
  if (!role) notFound();

  const canManage = can(me, "manage_permission");
  const deletion = canManage ? await checkDelete(prisma, me, event.id, role.id) : null;
  const held = offeredPermissions(role.permissions);
  const count = role.members.length;
  const affected =
    count === 0
      ? "Nobody has this role yet."
      : count === 1
        ? "A change applies at once to the 1 member with this role."
        : `A change applies at once to the ${count} members with this role.`;

  return (
    <>
      <div className="grid gap-4">
        <EventLink
          href={`/e/${event.slug}/roles`}
          className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Roles
        </EventLink>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0 wrap-anywhere">
            <PageHeading
              title={role.name}
              description={role.isDefault ? "New invitees get this role unless you choose another." : undefined}
            />
          </div>
          {canManage && (
            <div className="flex gap-2">
              <RenameRoleDialog slug={event.slug} role={{ id: role.id, name: role.name }} />
              {deletion && (
                <DeleteRoleDialog slug={event.slug} role={{ id: role.id, name: role.name }} {...deletion} />
              )}
            </div>
          )}
        </div>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Permissions</CardTitle>
            {canManage && <CardDescription>{affected}</CardDescription>}
          </CardHeader>
          <CardContent>
            {canManage ? (
              <RolePermissions
                slug={event.slug}
                roleId={role.id}
                held={held}
                mine={PERMISSIONS.filter((p) => can(me, p))}
                isOnlyWay={!me.isOwner && onlyWayToManage(membership, role.id)}
                empty={EMPTY}
              />
            ) : (
              <PermissionList held={held} empty={EMPTY} />
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Members</CardTitle>
            <CardDescription>{count === 0 ? "Nobody has this role yet." : `${count} with this role`}</CardDescription>
          </CardHeader>
          {count > 0 && (
            <CardContent>
              <ul className="grid gap-3 text-sm">
                {role.members.map((member) => (
                  <li key={member.id} className="wrap-anywhere">
                    <span className="block font-medium">{member.name}</span>
                    <span className="block text-muted-foreground tabular-nums">{member.phone}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          )}
        </Card>
      </div>
    </>
  );
}
