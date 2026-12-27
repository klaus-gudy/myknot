import Link from "next/link"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { contributionsByMember } from "@/lib/collectors"
import { NOT_ASSIGNED, contributorViewHref } from "@/lib/contributor-views"
import { formatAmount } from "@/lib/money"

type Props = Awaited<ReturnType<typeof contributionsByMember>> & { path: string }

const people = (count: number) => `${count} ${count === 1 ? "person" : "people"}`

/** What each member brought in. A name opens that member's people. */
export function MembersTable({ path, rows, totals }: Props) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>By member</CardTitle>
        <CardDescription>What each member&apos;s people have pledged and paid.</CardDescription>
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
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="font-medium wrap-anywhere whitespace-normal">
                  <span className="flex flex-wrap items-center gap-x-2">
                    <Link
                      href={contributorViewHref(path, { tab: "everyone", member: row.id })}
                      className="underline-offset-4 hover:underline"
                    >
                      {row.name}
                    </Link>
                    {!row.collects && row.id !== NOT_ASSIGNED && <Badge variant="outline">No longer collects</Badge>}
                  </span>
                  <span className="block font-normal text-muted-foreground lg:hidden">{people(row.people)}</span>
                </TableCell>
                <Amounts {...row} />
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell>
                Total
                <span className="block font-normal text-muted-foreground lg:hidden">{people(totals.people)}</span>
              </TableCell>
              <Amounts
                people={totals.people}
                pledged={totals.totalPledged}
                received={totals.totalReceived}
                owed={totals.totalOwed}
              />
            </TableRow>
          </TableFooter>
        </Table>
      </CardContent>
    </Card>
  )
}

function Amounts(row: { people: number; pledged: number; received: number; owed: number }) {
  return (
    <>
      <TableCell className="hidden text-right tabular-nums lg:table-cell">{row.people}</TableCell>
      <TableCell className="text-right tabular-nums">
        {formatAmount(row.pledged)}
        {/* Without room for every column, the rest sits under the pledges. */}
        <span className="block font-normal text-muted-foreground lg:hidden">{formatAmount(row.received)} received</span>
        <span className="block font-normal text-muted-foreground lg:hidden">{formatAmount(row.owed)} expected</span>
      </TableCell>
      <TableCell className="hidden text-right tabular-nums lg:table-cell">{formatAmount(row.received)}</TableCell>
      <TableCell className="hidden text-right tabular-nums lg:table-cell">{formatAmount(row.owed)}</TableCell>
    </>
  )
}
