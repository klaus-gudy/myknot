import { EventLink } from "@/components/event/page-area";
import { PageHeading } from "@/components/event/page-heading";
import { CreateRoleDialog, RoleActions } from "@/components/permissions/role-dialogs";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireRoleView } from "@/lib/event-context";
import { PERMISSION_MODULES, can, offeredPermissions } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { checkDelete, listRoles } from "@/lib/roles";
import { cn } from "@/lib/utils";

// The page before stays until this one is ready: see components/event/page-area.tsx.
export const instant = false;

export default async function RolesPage({ params }: PageProps<"/e/[slug]/roles">) {
  const { slug } = await params;
  const { event, me } = await requireRoleView(slug);
  const roles = await Promise.all(
    (await listRoles(event.id)).map(async (role) => ({
      ...role,
      deletion: can(me, "delete_roles") ? await checkDelete(prisma, me, event.id, role.id) : null,
    })),
  );

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageHeading title="Roles" description="What each role allows. Members can have more than one." />
        {can(me, "create_roles") && <CreateRoleDialog slug={event.slug} />}
      </div>
      <Card>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Role</TableHead>
                <TableHead className="hidden lg:table-cell">Permissions</TableHead>
                <TableHead className="hidden text-right lg:table-cell">Members</TableHead>
                <TableHead className="w-0"><span className="sr-only">Actions</span></TableHead>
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
                    {/* Without room for every column, the rest sits under the name. */}
                    <span className="block font-normal text-muted-foreground lg:hidden">
                      {role.memberCount} {role.memberCount === 1 ? "member" : "members"}
                    </span>
                    <PermissionSummary permissions={role.permissions} className="mt-2 lg:hidden" />
                  </TableCell>
                  <TableCell className="hidden whitespace-normal lg:table-cell">
                    <PermissionSummary permissions={role.permissions} />
                  </TableCell>
                  <TableCell className="hidden text-right text-muted-foreground tabular-nums lg:table-cell">{role.memberCount}</TableCell>
                  <TableCell className="text-right">
                    <RoleActions slug={event.slug} role={{ id: role.id, name: role.name }} canRename={can(me, "rename_roles")} deletion={role.deletion} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </>
  );
}

/** The modules a role has permissions in, with how many. Its own page has them all. */
function PermissionSummary({ permissions, className }: { permissions: string[]; className?: string }) {
  const held = offeredPermissions(permissions);
  const modules = PERMISSION_MODULES.map(({ module, items }) => ({
    module,
    count: items.filter((choice) => held.includes(choice.permission)).length,
  })).filter(({ count }) => count > 0);
  if (modules.length === 0) return null;
  return (
    <span className={cn("flex flex-wrap gap-1", className)}>
      {modules.map(({ module, count }) => (
        <Badge key={module} variant="secondary" className="max-lg:px-1.5 max-lg:text-[11px]">
          {module} <span className="text-muted-foreground tabular-nums">{count}</span>
          <span className="sr-only"> {count === 1 ? "permission" : "permissions"}</span>
        </Badge>
      ))}
    </span>
  );
}
