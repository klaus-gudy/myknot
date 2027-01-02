import { Users } from "lucide-react";
import { notFound } from "next/navigation";
import { EventLink } from "@/components/event/page-area";
import { PageHeading } from "@/components/event/page-heading";
import { AddGroupButton, GroupMenu, UsualGroupsButton } from "@/components/groups/group-buttons";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { seesEveryone } from "@/lib/contributor-access";
import { getEventContext } from "@/lib/event-context";
import { listGroups } from "@/lib/groups";
import { can } from "@/lib/permissions";

// The page before stays until this one is ready: see components/event/page-area.tsx.
export const instant = false;

export default async function GroupsPage({ params }: PageProps<"/e/[slug]/groups">) {
  const { slug } = await params;
  const { event, me } = await getEventContext(slug);
  const canManage = can(me, "manage_groups");
  if (!canManage && !can(me, "see_group_totals")) notFound();
  const opens = seesEveryone(me);
  const groups = await listGroups(event.id);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageHeading title="Groups" description="Family, friends, colleagues." />
        {canManage && groups.length > 0 && <AddGroupButton slug={event.slug} />}
      </div>
      <Card>
        <CardContent>
          {groups.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-12 text-center">
              <div className="flex size-12 items-center justify-center rounded-full bg-muted">
                <Users className="size-6 text-muted-foreground" />
              </div>
              <h2 className="font-medium">No groups yet</h2>
              <p className="max-w-sm text-sm text-muted-foreground">
                Put people in groups to list them apart and see what each group gives.
              </p>
              {canManage && (
                <div className="flex flex-wrap justify-center gap-2">
                  <UsualGroupsButton slug={event.slug} />
                  <AddGroupButton slug={event.slug} variant="outline" />
                </div>
              )}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Group</TableHead>
                  <TableHead className="text-right">People</TableHead>
                  {canManage && (
                    <TableHead className="w-0">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {groups.map((group) => (
                  <TableRow key={group.id}>
                    <TableCell className="font-medium wrap-anywhere whitespace-normal">
                      {opens ? (
                        <EventLink href={`/e/${event.slug}/groups/${group.id}`} className="underline-offset-4 hover:underline">
                          {group.name}
                        </EventLink>
                      ) : (
                        group.name
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{group.people}</TableCell>
                    {canManage && (
                      <TableCell>
                        <GroupMenu slug={event.slug} group={group} />
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </>
  );
}
