import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { EventLink } from "@/components/event/page-area"
import type { contributionsByMember } from "@/lib/collectors"
import { NOT_ASSIGNED, contributorViewHref } from "@/lib/contributor-views"
import { formatAmount } from "@/lib/money"

type Row = Awaited<ReturnType<typeof contributionsByMember>>["rows"][number]
type Amounts = Pick<Row, "people" | "pledged" | "received" | "owed">

const people = (count: number) => `${count} ${count === 1 ? "person" : "people"}`

/** What each member brought in, with the totals beside it on the dashboard. A name opens that member's people. */
export function CollectionsByMember({ path, rows, totals }: { path: string; rows: Row[]; totals: Amounts }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Collections by member</CardTitle>
        <CardDescription>What each member&apos;s people pledged, and how much of it has arrived.</CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Member</TableHead>
              <TableHead className="hidden text-right lg:table-cell">People</TableHead>
              <TableHead className="text-right">Pledged</TableHead>
              <TableHead className="hidden text-right lg:table-cell">Received</TableHead>
              <TableHead className="hidden text-right lg:table-cell">Still expected</TableHead>
              <TableHead className="hidden lg:table-cell">Share received</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="font-medium wrap-anywhere whitespace-normal">
                  <span className="flex flex-wrap items-center gap-x-2">
                    <EventLink
                      href={contributorViewHref(path, { tab: "everyone", member: row.id })}
                      className="underline-offset-4 hover:underline"
                    >
                      {row.name}
                    </EventLink>
                    {!row.collects && row.id !== NOT_ASSIGNED && <Badge variant="outline">No longer collects</Badge>}
                  </span>
                  <span className="block font-normal text-muted-foreground lg:hidden">{people(row.people)}</span>
                </TableCell>
                <AmountCells {...row} />
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell>
                Total
                <span className="block font-normal text-muted-foreground lg:hidden">{people(totals.people)}</span>
              </TableCell>
              <AmountCells {...totals} />
            </TableRow>
          </TableFooter>
        </Table>
      </CardContent>
    </Card>
  )
}

function AmountCells({ people, pledged, received, owed }: Amounts) {
  return (
    <>
      <TableCell className="hidden text-right tabular-nums lg:table-cell">{people}</TableCell>
      <TableCell className="text-right tabular-nums">
        {formatAmount(pledged)}
        {/* Without room for every column, the rest sits under the pledges. */}
        <span className="block font-normal text-muted-foreground lg:hidden">{formatAmount(received)} received</span>
        <span className="block font-normal text-muted-foreground lg:hidden">{formatAmount(owed)} expected</span>
        <span className="mt-1 flex justify-end lg:hidden">
          <ShareReceived pledged={pledged} owed={owed} />
        </span>
      </TableCell>
      <TableCell className="hidden text-right tabular-nums lg:table-cell">{formatAmount(received)}</TableCell>
      <TableCell className="hidden text-right tabular-nums lg:table-cell">{formatAmount(owed)}</TableCell>
      <TableCell className="hidden lg:table-cell">
        <ShareReceived pledged={pledged} owed={owed} />
      </TableCell>
    </>
  )
}

/** How much of the pledges has arrived. Extra money is left out: it must not hide what others owe. */
function ShareReceived({ pledged, owed }: Pick<Amounts, "pledged" | "owed">) {
  if (pledged === 0) return <span className="font-normal text-muted-foreground">—</span>
  // Rounded down, so 100% means nothing is owed.
  const share = Math.floor(((pledged - owed) / pledged) * 100)
  return (
    <span className="flex items-center gap-2">
      <span aria-hidden className="block h-2 w-20 overflow-hidden rounded-full bg-muted">
        <span className="block h-full rounded-full bg-primary" style={{ width: `${share}%` }} />
      </span>
      <span className="w-9 text-right font-normal text-muted-foreground tabular-nums">{share}%</span>
    </span>
  )
}
