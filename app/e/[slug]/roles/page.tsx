import { EventLink } from "@/components/event/page-area";
import { PageHeading } from "@/components/event/page-heading";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireRoleView } from "@/lib/event-context";
import { offeredPermissions } from "@/lib/permissions";
import { listRoles } from "@/lib/roles";

// The page before stays until this one is ready: see components/event/page-area.tsx.
export const instant = false;

export default async function RolesPage({ params }: PageProps<"/e/[slug]/roles">) {
  const { slug } = await params;
  const { event } = await requireRoleView(slug);
  const roles = await listRoles(event.id);

  return (
    <>
      <PageHeading title="Roles" description="What each role allows. Members can have more than one." />
      <Card>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Role</TableHead>
                <TableHead className="text-right">Permissions</TableHead>
                <TableHead className="text-right">Members</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {roles.map((role) => (
                <TableRow key={role.id}>
                  <TableCell className="font-medium wrap-anywhere whitespace-normal">
                    <span className="flex flex-wrap items-center gap-x-2">
                      <EventLink
                        href={`/e/${event.slug}/roles/${role.id}`}
                        className="underline-offset-4 hover:underline"
                      >
                        {role.name}
                      </EventLink>
                      {role.isDefault && <Badge variant="outline">Default</Badge>}
                    </span>
                  </TableCell>
                  <TableCell className="text-right text-muted-foreground tabular-nums">
                    {offeredPermissions(role.permissions).length}
                  </TableCell>
                  <TableCell className="text-right text-muted-foreground tabular-nums">{role.memberCount}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </>
  );
}
