import { cn } from "cn";
import { Suspense } from "react";
import { PermissionsDialog } from "@/components/committee/permissions-dialog";
import { InviteDialog } from "@/components/committee/invite-dialog";
import { RolePermissionsDialog } from "@/components/committee/role-permissions-dialog";
import { RevokeInviteButton } from "@/components/committee/revoke-invite-button";
import { PageHeading, TablePageSkeleton } from "@/components/event/page-heading";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatTime } from "@/lib/dates";
import { getEventContext } from "@/lib/event-context";
import { listPendingInvitations } from "@/lib/invitations";
import { formatPhone } from "@/lib/phone";
import { PERMISSIONS, can, canAssignRole, combinePermissions, compareRoles, extraPermissionLabels, permissionLabels } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

export default function CommitteePage({
  params,
}: PageProps<"/e/[slug]/committee">) {
  return (
    <Suspense fallback={<TablePageSkeleton />}>
      <Committee params={params} />
    </Suspense>
  );
}

async function Committee({
  params,
}: {
  params: PageProps<"/e/[slug]/committee">["params"];
}) {
  const { slug } = await params;
  const { session, event, membership, me } = await getEventContext(slug);
  const canInvite = can(me, "members.invite");
  const canManagePermissions = can(me, "roles.manage");
  const mine = PERMISSIONS.filter((p) => can(me, p));

  const [members, roles] = await Promise.all([
    prisma.membership.findMany({
      where: { eventId: event.id, status: "ACTIVE" },
      include: {
        user: { select: { name: true, phone: true } },
        role: { select: { name: true, permissions: true } },
      },
      orderBy: { joinedAt: "asc" },
    }),
    prisma.role.findMany({
      where: { eventId: event.id },
      include: { _count: { select: { memberships: { where: { status: "ACTIVE" } } } } },
    }),
  ]);
  roles.sort(compareRoles);
  const invitations = canInvite ? await listPendingInvitations(event.id) : null;
  const assignableRoles = roles.filter((role) =>
    canAssignRole(me, role.permissions),
  );
  // The default role can be given more than this member may hand out. Then
  // suggest the last one they can, never the most senior.
  const defaultRole =
    assignableRoles.find((role) => role.isDefault) ?? assignableRoles.at(-1);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageHeading
          title="Committee"
          description="The people organizing this event and their roles."
        />
        {canInvite && defaultRole && (
          <InviteDialog
            slug={event.slug}
            eventName={event.name}
            roles={assignableRoles.map((role) => ({
              id: role.id,
              name: role.name,
            }))}
            defaultRoleId={defaultRole.id}
          />
        )}
      </div>

      <Tabs defaultValue="members" className="gap-4">
        <TabsList>
          <TabsTrigger value="members" className="px-3">Members</TabsTrigger>
          <TabsTrigger value="roles" className="px-3">Roles</TabsTrigger>
          {invitations && (
            <TabsTrigger value="invitations" className="px-3">
              Invitations
              {invitations.length > 0 && <span className="text-muted-foreground tabular-nums">{invitations.length}</span>}
            </TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="members">
          <Card>
            <CardHeader>
              <CardTitle>Members</CardTitle>
              <CardDescription>
                {members.length} {members.length === 1 ? "member" : "members"}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead className="hidden lg:table-cell">Phone</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead className="hidden text-right lg:table-cell">Joined</TableHead>
                    {canManagePermissions && <TableHead className="w-0"><span className="sr-only">Permissions</span></TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {members.map((m) => (
                    <TableRow key={m.id}>
                      <TableCell className="font-medium wrap-anywhere whitespace-normal">
                        <span className="flex flex-wrap items-center gap-x-2">
                          {m.user.name ?? "—"}
                          {m.userId === event.ownerId && <Badge variant="secondary">Owner</Badge>}
                        </span>
                        {/* Without room for every column, details sit under the name and role. */}
                        <span className="block font-normal whitespace-nowrap text-muted-foreground tabular-nums lg:hidden">
                          {formatPhone(m.user.phone)}
                        </span>
                      </TableCell>
                      <TableCell className="hidden text-muted-foreground tabular-nums lg:table-cell">
                        {formatPhone(m.user.phone)}
                      </TableCell>
                      <TableCell className="whitespace-normal">
                        {m.role.name}
                        {extraPermissionLabels(m.role.permissions, m.extraPermissions).map((label) => (
                          <span key={label} className="block text-primary">+ {label}</span>
                        ))}
                        <span className="block text-muted-foreground lg:hidden">
                          Joined {formatTime(m.joinedAt)}
                        </span>
                      </TableCell>
                      <TableCell className="hidden text-right text-muted-foreground lg:table-cell">
                        {formatTime(m.joinedAt)}
                      </TableCell>
                      {canManagePermissions && (
                        <TableCell className="text-right">
                          {m.userId !== event.ownerId && m.userId !== session.userId && (
                            <PermissionsDialog
                              slug={event.slug}
                              member={{ id: m.id, name: m.user.name ?? formatPhone(m.user.phone), roleName: m.role.name }}
                              fromRole={combinePermissions(m.role.permissions)}
                              extra={m.extraPermissions}
                              mine={mine}
                            />
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="roles">
          <Card>
            <CardHeader>
              <CardTitle>Roles</CardTitle>
              <CardDescription>New invitees get the default role.</CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Role</TableHead>
                    <TableHead className="hidden lg:table-cell">Permissions</TableHead>
                    <TableHead className="text-right">Members</TableHead>
                    {canManagePermissions && <TableHead className="w-0"><span className="sr-only">Change</span></TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {roles.map((role) => (
                    <TableRow key={role.id}>
                      <TableCell className="font-medium wrap-anywhere whitespace-normal">
                        <span className="flex flex-wrap items-center gap-x-2">
                          {role.name}
                          {role.isDefault && <Badge variant="outline">Default</Badge>}
                        </span>
                        <PermissionList permissions={role.permissions} className="font-normal lg:hidden" />
                      </TableCell>
                      <TableCell className="hidden whitespace-normal lg:table-cell">
                        <PermissionList permissions={role.permissions} />
                      </TableCell>
                      <TableCell className="text-right text-muted-foreground tabular-nums">
                        {role._count.memberships}
                      </TableCell>
                      {canManagePermissions && (
                        <TableCell className="text-right">
                          <RolePermissionsDialog
                            slug={event.slug}
                            role={{ id: role.id, name: role.name, memberCount: role._count.memberships }}
                            current={combinePermissions(role.permissions)}
                            mine={mine}
                            isOwnRole={!me.isOwner && role.id === membership.roleId}
                          />
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        {invitations && (
          <TabsContent value="invitations">
            <Card>
              <CardHeader>
                <CardTitle>Invitations</CardTitle>
                <CardDescription>
                  {invitations.length === 0
                    ? "No invites waiting."
                    : "Waiting for these people to accept their link."}
                </CardDescription>
              </CardHeader>
              {invitations.length > 0 && (
                <CardContent>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Phone</TableHead>
                        <TableHead>Role</TableHead>
                        <TableHead className="hidden lg:table-cell">Invited by</TableHead>
                        <TableHead className="hidden lg:table-cell">Expires</TableHead>
                        <TableHead className="w-0"><span className="sr-only">Cancel</span></TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {invitations.map((invite) => (
                        <TableRow key={invite.id}>
                          <TableCell className="tabular-nums">
                            {formatPhone(invite.phone)}
                            <span className="block wrap-anywhere whitespace-normal text-muted-foreground lg:hidden">
                              By {invite.invitedBy.name ?? "—"}
                            </span>
                          </TableCell>
                          <TableCell className="whitespace-normal">
                            {invite.role?.name ?? defaultRole?.name}
                            <span className="block text-muted-foreground lg:hidden">
                              Expires {formatTime(invite.expiresAt)}
                            </span>
                          </TableCell>
                          <TableCell className="hidden text-muted-foreground lg:table-cell">
                            {invite.invitedBy.name ?? "—"}
                          </TableCell>
                          <TableCell className="hidden text-muted-foreground lg:table-cell">
                            {formatTime(invite.expiresAt)}
                          </TableCell>
                          <TableCell>
                            <RevokeInviteButton slug={event.slug} invitationId={invite.id} />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              )}
            </Card>
          </TabsContent>
        )}
      </Tabs>
    </>
  );
}

/** What a role allows. Everyone in the event may see this, as they can see roles. */
function PermissionList({ permissions, className }: { permissions: string[]; className?: string }) {
  const labels = permissionLabels(permissions);
  return (
    <span className={cn("block text-muted-foreground", className)}>
      {labels.length === 0 && "See the event only"}
      {labels.map((label) => (
        <span key={label} className="block">{label}</span>
      ))}
    </span>
  );
}
