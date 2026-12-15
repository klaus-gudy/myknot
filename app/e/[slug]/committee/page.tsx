import { Suspense } from "react";
import { PageHeading, PageSkeleton } from "@/components/event/page-heading";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getEventContext } from "@/lib/event-context";
import { compareRoles } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

export default function CommitteePage({ params }: PageProps<"/e/[slug]/committee">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Committee params={params} />
    </Suspense>
  );
}

const joinedFormat = new Intl.DateTimeFormat("en", { day: "numeric", month: "short", year: "numeric" });

async function Committee({ params }: { params: PageProps<"/e/[slug]/committee">["params"] }) {
  const { slug } = await params;
  const { event } = await getEventContext(slug);

  const [members, roles] = await Promise.all([
    prisma.membership.findMany({
      where: { eventId: event.id, status: "ACTIVE" },
      include: { user: { select: { name: true, phone: true } }, role: { select: { name: true } } },
      orderBy: { joinedAt: "asc" },
    }),
    prisma.role.findMany({
      where: { eventId: event.id },
      include: { _count: { select: { memberships: true } } },
    }),
  ]);
  roles.sort(compareRoles);

  return (
    <>
      <PageHeading title="Committee" description="The people organizing this event and their roles." />

      <div className="grid gap-6 xl:grid-cols-[1fr_300px]">
        <Card className="self-start">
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
                  <TableHead>Phone</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead className="text-right">Joined</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {members.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="font-medium">
                      {m.user.name ?? "—"}
                      {m.userId === event.ownerId && (
                        <Badge variant="secondary" className="ml-2">
                          Owner
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground tabular-nums">{m.user.phone}</TableCell>
                    <TableCell>{m.role.name}</TableCell>
                    <TableCell className="text-right text-muted-foreground">
                      {joinedFormat.format(m.joinedAt)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card className="self-start">
          <CardHeader>
            <CardTitle>Roles</CardTitle>
            <CardDescription>New invitees get the default role.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-1 text-sm">
              {roles.map((role) => (
                <li key={role.id} className="flex items-center justify-between rounded-md px-2 py-1.5">
                  <span className="flex items-center gap-2">
                    {role.name}
                    {role.isDefault && <Badge variant="outline">Default</Badge>}
                  </span>
                  <span className="text-muted-foreground tabular-nums">{role._count.memberships}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
