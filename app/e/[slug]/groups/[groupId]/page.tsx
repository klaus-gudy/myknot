import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { EventLink } from "@/components/event/page-area";
import { PageHeading } from "@/components/event/page-heading";
import { AddPeopleButton, GroupPledgeButton, TakeOutButton } from "@/components/groups/group-people";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { covers, editablePeople, listOf, coversNobody, seesEveryone, visiblePayments } from "@/lib/contributor-access";
import { getEventContext } from "@/lib/event-context";
import { loadGroup } from "@/lib/groups";
import { amountInputValue, formatAmount, formatPlainAmount } from "@/lib/money";
import { can } from "@/lib/permissions";

// The page before stays until this one is ready: see components/event/page-area.tsx.
export const instant = false;

export default async function GroupPage({ params }: PageProps<"/e/[slug]/groups/[groupId]">) {
  const { slug, groupId } = await params;
  const { event, me } = await getEventContext(slug);
  const canManage = can(me, "manage_groups");
  // Its people can belong to any member.
  if ((!canManage && !can(me, "see_group_totals")) || !seesEveryone(me)) notFound();
  const group = await loadGroup(event.id, groupId);
  if (!group) notFound();
  const { people, pledged, responsible } = group;
  const seesPaid = visiblePayments(me) === "everyone";
  const editable = editablePeople(me);
  const mayEdit = (person: (typeof people)[number]) => covers(editable[listOf(person)], person);
  const canEdit = !coversNobody(editable);

  return (
    <>
      <div className="grid gap-4">
        <EventLink
          href={`/e/${event.slug}/groups`}
          className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Groups
        </EventLink>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0 wrap-anywhere">
            <PageHeading
              title={group.name}
              description={
                pledged > 0
                  ? `${formatAmount(pledged)} pledged together${responsible ? `. ${responsible.name} answers for it.` : "."}`
                  : "Nothing pledged yet."
              }
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {canEdit && <AddPeopleButton slug={event.slug} groupId={group.id} variant={people.length > 0 ? "outline" : undefined} />}
            {canManage && canEdit && people.length > 0 && (
              <GroupPledgeButton
                slug={event.slug}
                group={{
                  id: group.id,
                  name: group.name,
                  total: amountInputValue(pledged),
                  responsibleId: responsible?.id ?? people[0].id,
                  people: people.map((p) => ({ id: p.id, name: p.name, part: amountInputValue(p.pledgeAmount) })),
                }}
              />
            )}
          </div>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>People</CardTitle>
          <CardDescription>
            {people.length === 0
              ? "Nobody is in this group yet."
              : `${people.length} ${people.length === 1 ? "person" : "people"} · Amounts in TZS`}
          </CardDescription>
        </CardHeader>
        {people.length > 0 && (
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead className="text-right">Pledged</TableHead>
                  {seesPaid && <TableHead className="text-right">Paid</TableHead>}
                  {canEdit && (
                    <TableHead className="w-0">
                      <span className="sr-only">Take out</span>
                    </TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {people.map((person) => (
                  <TableRow key={person.id}>
                    <TableCell className="font-medium wrap-anywhere whitespace-normal">
                      <span className="flex flex-wrap items-center gap-x-2">
                        <EventLink
                          href={`/e/${event.slug}/contributors/${person.id}`}
                          className="underline-offset-4 hover:underline"
                        >
                          {person.name}
                        </EventLink>
                        {person.id === responsible?.id && <Badge variant="outline">Answers for it</Badge>}
                      </span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {person.pledgeAmount > 0 ? formatPlainAmount(person.pledgeAmount) : <span className="text-muted-foreground">—</span>}
                    </TableCell>
                    {seesPaid && (
                      <TableCell className="text-right tabular-nums">
                        {person.paid > 0 ? formatPlainAmount(person.paid) : <span className="text-muted-foreground">—</span>}
                      </TableCell>
                    )}
                    {canEdit && (
                      <TableCell>{mayEdit(person) && <TakeOutButton slug={event.slug} person={person} />}</TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        )}
      </Card>
    </>
  );
}
