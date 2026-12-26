import { Suspense } from "react";
import { InviteDialog } from "@/components/committee/invite-dialog";
import { RevokeInviteButton } from "@/components/committee/revoke-invite-button";
import { PageHeading, PageSkeleton } from "@/components/event/page-heading";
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
import { getEventContext } from "@/lib/event-context";
import { listPendingInvitations } from "@/lib/invitations";
import { can, canAssignRole, compareRoles } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

export default function CommitteePage({
  params,
}: PageProps<"/e/[slug]/committee">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Committee params={params} />
    </Suspense>
  );
}

const joinedFormat = new Intl.DateTimeFormat("en", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

async function Committee({
  params,
}: {
  params: PageProps<"/e/[slug]/committee">["params"];
}) {
  const { slug } = await params;
  const { event, membership, isOwner } = await getEventContext(slug);
  const me = { isOwner, permissions: membership.role.permissions };
  const canInvite = can(me, "members.invite");

  const [members, roles] = await Promise.all([
    prisma.membership.findMany({
      where: { eventId: event.id, status: "ACTIVE" },
      include: {
        user: { select: { name: true, phone: true } },
        role: { select: { name: true } },
      },
      orderBy: { joinedAt: "asc" },
    }),
    prisma.role.findMany({
      where: { eventId: event.id },
      include: { _count: { select: { memberships: true } } },
    }),
  ]);
  roles.sort(compareRoles);
  const invitations = canInvite ? await listPendingInvitations(event.id) : [];
  const assignableRoles = roles.filter((role) =>
    canAssignRole(me, role.permissions),
  );
  const defaultRole =
    roles.find((role) => role.isDefault) ?? assignableRoles[0];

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

      <div className="grid gap-6 xl:grid-cols-[1fr_300px]">
        <div className="grid content-start gap-6">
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
                        <span className="block font-normal text-muted-foreground tabular-nums lg:hidden">
                          {m.user.phone}
                        </span>
                      </TableCell>
                      <TableCell className="hidden text-muted-foreground tabular-nums lg:table-cell">
                        {m.user.phone}
                      </TableCell>
                      <TableCell>
                        {m.role.name}
                        <span className="block text-muted-foreground lg:hidden">
                          Joined {joinedFormat.format(m.joinedAt)}
                        </span>
                      </TableCell>
                      <TableCell className="hidden text-right text-muted-foreground lg:table-cell">
                        {joinedFormat.format(m.joinedAt)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          {invitations.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Pending invitations</CardTitle>
                <CardDescription>
                  Waiting for these people to accept their link.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Phone</TableHead>
                      <TableHead>Role</TableHead>
                      <TableHead className="hidden lg:table-cell">Invited by</TableHead>
                      <TableHead className="hidden lg:table-cell">Expires</TableHead>
                      <TableHead className="w-0" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {invitations.map((invite) => (
                      <TableRow key={invite.id}>
                        <TableCell className="tabular-nums">
                          {invite.phone}
                          <span className="block wrap-anywhere whitespace-normal text-muted-foreground lg:hidden">
                            By {invite.invitedBy.name ?? "—"}
                          </span>
                        </TableCell>
                        <TableCell className="whitespace-normal">
                          {invite.role?.name ?? defaultRole?.name}
                          <span className="block text-muted-foreground lg:hidden">
                            Expires {joinedFormat.format(invite.expiresAt)}
                          </span>
                        </TableCell>
                        <TableCell className="hidden text-muted-foreground lg:table-cell">
                          {invite.invitedBy.name ?? "—"}
                        </TableCell>
                        <TableCell className="hidden text-muted-foreground lg:table-cell">
                          {joinedFormat.format(invite.expiresAt)}
                        </TableCell>
                        <TableCell>
                          <RevokeInviteButton
                            slug={event.slug}
                            invitationId={invite.id}
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}
        </div>

        <Card className="self-start">
          <CardHeader>
            <CardTitle>Roles</CardTitle>
            <CardDescription>
              New invitees get the default role.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-1 text-sm">
              {roles.map((role) => (
                <li
                  key={role.id}
                  className="flex items-center justify-between rounded-md px-2 py-1.5"
                >
                  <span className="flex items-center gap-2">
                    {role.name}
                    {role.isDefault && <Badge variant="outline">Default</Badge>}
                  </span>
                  <span className="text-muted-foreground tabular-nums">
                    {role._count.memberships}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
