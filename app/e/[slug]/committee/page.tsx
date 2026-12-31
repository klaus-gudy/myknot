import { MemberMenu } from "@/components/committee/member-menu";
import { InviteDialog } from "@/components/committee/invite-dialog";
import { RevokeInviteButton } from "@/components/committee/revoke-invite-button";
import { PageHeading } from "@/components/event/page-heading";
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
import { listCollectors } from "@/lib/collectors";
import { formatTime } from "@/lib/dates";
import { getEventContext } from "@/lib/event-context";
import { listPendingInvitations } from "@/lib/invitations";
import { WITH_ROLES, memberPermissions, roleNames, rolesOf, visibleExtras } from "@/lib/member-roles";
import { formatPhone } from "@/lib/phone";
import {
  PERMISSIONS,
  PERMISSION_LABELS,
  can,
  canAssignRole,
  compareRoles,
  lackedPermissions,
  type Permission,
} from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

// The page before stays until this one is ready: see components/event/page-area.tsx.
export const instant = false;

export default async function CommitteePage({ params }: PageProps<"/e/[slug]/committee">) {
  const { slug } = await params;
  const { session, event, me } = await getEventContext(slug);
  const canInvite = can(me, "invite_members");
  const canManagePermissions = can(me, "give_extra_permissions");
  const seesMembers = can(me, "see_members");
  const seesInvites = canInvite || can(me, "see_all_invitations");
  const phoneOf = (m: { userId: string; user: { phone: string } }) =>
    m.userId === session.userId || can(me, "see_member_phones") ? formatPhone(m.user.phone) : null;
  const canManageRoles = can(me, "manage_member_roles");
  const canRemove = can(me, "remove_members");
  const canAct = canManagePermissions || canManageRoles || canRemove;
  const canMove = can(me, "move_guests") && can(me, "move_contributors");
  const mine = PERMISSIONS.filter((p) => can(me, p));

  const [members, roles, collected, collectors] = await Promise.all([
    prisma.membership.findMany({
      // Without the permission, only the member themselves is read.
      where: { eventId: event.id, status: "ACTIVE", ...(!seesMembers && { userId: session.userId }) },
      include: {
        user: { select: { name: true, phone: true } },
        ...WITH_ROLES,
      },
      orderBy: { joinedAt: "asc" },
    }),
    prisma.role.findMany({ where: { eventId: event.id } }),
    canRemove ? prisma.contributor.groupBy({ by: ["collectorId"], where: { eventId: event.id }, _count: true }) : [],
    canRemove && canMove ? Promise.all([listCollectors(event.id, "guests"), listCollectors(event.id)]) : null,
  ]);
  // Those who can have anyone, whichever list they are on.
  const receivers = collectors && collectors[0].filter((a) => collectors[1].some((b) => a.userId === b.userId));
  roles.sort(compareRoles);
  const invitations = seesInvites
    ? await listPendingInvitations(event.id, can(me, "see_all_invitations") ? undefined : session.userId)
    : null;
  const assignableRoles = roles.filter((role) =>
    canAssignRole(me, role.permissions),
  );
  const roleChoices = roles.map((role) => {
    if (canAssignRole(me, role.permissions)) return { id: role.id, name: role.name };
    // Only those who may see roles learn what is in one.
    const what = can(me, "view_roles") ? `: ${lackedPermissions(me, role.permissions).join(", ")}` : "";
    return {
      id: role.id,
      name: role.name,
      refused: `You can't give or remove this. It allows more than you may do${what}.`,
    };
  });
  // The default role can be given more than this member may hand out. Then
  // suggest the last one they can, never the most senior.
  const defaultRole =
    assignableRoles.find((role) => role.isDefault) ?? assignableRoles.at(-1);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageHeading
          title="Committee"
          description={seesMembers ? "The people organizing this event and their roles." : "Your place in this event."}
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
        {invitations && (
          <TabsList>
            <TabsTrigger value="members" className="px-3">Members</TabsTrigger>
            <TabsTrigger value="invitations" className="px-3">
              Invitations
              {invitations.length > 0 && <span className="text-muted-foreground tabular-nums">{invitations.length}</span>}
            </TabsTrigger>
          </TabsList>
        )}

        <TabsContent value="members">
          <Card>
            <CardHeader>
              <CardTitle>{seesMembers ? "Members" : "You"}</CardTitle>
              {seesMembers && (
                <CardDescription>
                  {members.length} {members.length === 1 ? "member" : "members"}
                </CardDescription>
              )}
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead className="hidden lg:table-cell">Phone</TableHead>
                    <TableHead>Roles</TableHead>
                    <TableHead className="hidden text-right lg:table-cell">Joined</TableHead>
                    {canAct && <TableHead className="w-0"><span className="sr-only">Actions</span></TableHead>}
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
                          {phoneOf(m)}
                        </span>
                      </TableCell>
                      <TableCell className="hidden text-muted-foreground tabular-nums lg:table-cell">
                        {phoneOf(m) ?? "—"}
                      </TableCell>
                      <TableCell className="whitespace-normal">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          {roleNames(rolesOf(m))}
                          <Extras permissions={visibleExtras(me, m)} />
                        </span>
                        <span className="block text-muted-foreground lg:hidden">
                          Joined {formatTime(m.joinedAt)}
                        </span>
                      </TableCell>
                      <TableCell className="hidden text-right text-muted-foreground lg:table-cell">
                        {formatTime(m.joinedAt)}
                      </TableCell>
                      {canAct && (
                        <TableCell className="text-right">
                          {m.userId !== event.ownerId && m.userId !== session.userId && (
                            <MemberMenu
                              slug={event.slug}
                              member={{
                                id: m.id,
                                name: m.user.name ?? phoneOf(m) ?? "this member",
                                roleIds: m.roles.map(({ role }) => role.id),
                              }}
                              remove={
                                canRemove && canAssignRole(me, memberPermissions(m))
                                  ? {
                                      people: collected.find((c) => c.collectorId === m.userId)?._count ?? 0,
                                      receivers: receivers?.filter((r) => r.userId !== m.userId) ?? null,
                                    }
                                  : null
                              }
                              roles={canManageRoles ? roleChoices : null}
                              extras={
                                canManagePermissions
                                  ? {
                                      given: m.extraPermissions,
                                      allowedBy: roles.map(({ id, name, permissions }) => ({ id, name, permissions })),
                                      mine,
                                    }
                                  : null
                              }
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
                            {invite.role?.name ?? roles.find((role) => role.isDefault)?.name}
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
                            {(can(me, "cancel_all_invitations") || (canInvite && invite.invitedById === session.userId)) && (
                              <RevokeInviteButton slug={event.slug} invitationId={invite.id} />
                            )}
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

/** How many permissions someone has on top of their roles. "Access" says which. */
function Extras({ permissions }: { permissions: Permission[] }) {
  if (permissions.length === 0) return null;
  return (
    <Badge variant="secondary" title={permissions.map((p) => PERMISSION_LABELS[p]).join(", ")}>
      +{permissions.length} more<span className="sr-only"> permissions of their own</span>
    </Badge>
  );
}
