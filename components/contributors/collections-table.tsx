import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { EventLink } from "@/components/event/page-area"
import { formatAmount } from "@/lib/money"
import { shareReceived } from "@/lib/payments"

type Amounts = { people: number; pledged: number; received: number; owed: number }
/** With `href` the name opens the people behind it. */
type Row = Amounts & { id: string; name: string; href?: string; badge?: string }

const people = (count: number) => `${count} ${count === 1 ? "person" : "people"}`

/** What came in for each member or group, with the event's totals under it. */
export function CollectionsTable({
  title,
  description,
  heading,
  rows,
  totals,
}: {
  title: string
  description: string
  /** What a row is. */
  heading: string
  rows: Row[]
  totals: Amounts
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{heading}</TableHead>
              <TableHead className="hidden text-right lg:table-cell">People</TableHead>
              <TableHead className="text-right">Pledged</TableHead>
              <TableHead className="hidden text-right lg:table-cell">Collected</TableHead>
              <TableHead className="hidden text-right lg:table-cell">Outstanding</TableHead>
              <TableHead className="hidden lg:table-cell">Share collected</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="font-medium wrap-anywhere whitespace-normal">
                  <span className="flex flex-wrap items-center gap-x-2">
                    {row.href ? (
                      <EventLink href={row.href} className="underline-offset-4 hover:underline">
                        {row.name}
                      </EventLink>
                    ) : (
                      row.name
                    )}
                    {row.badge && <Badge variant="outline">{row.badge}</Badge>}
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
        <span className="block font-normal text-muted-foreground lg:hidden">{formatAmount(received)} collected</span>
        <span className="block font-normal text-muted-foreground lg:hidden">{formatAmount(owed)} outstanding</span>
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

function ShareReceived({ pledged, owed }: Pick<Amounts, "pledged" | "owed">) {
  const share = shareReceived(pledged, owed)
  if (share === null) return <span className="font-normal text-muted-foreground">—</span>
  return (
    <span className="flex items-center gap-2">
      <span aria-hidden className="block h-2 w-20 overflow-hidden rounded-full bg-muted">
        <span className="block h-full rounded-full bg-primary" style={{ width: `${share}%` }} />
      </span>
      <span className="w-9 text-right font-normal text-muted-foreground tabular-nums">{share}%</span>
    </span>
  )
}
