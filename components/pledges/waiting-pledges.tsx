import { PledgeDecision } from "@/components/pledges/pledge-decision"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { formatTime } from "@/lib/dates"
import { formatAmount } from "@/lib/money"
import { formatPhone } from "@/lib/phone"
import type { listWaitingPledges } from "@/lib/pledges"

type Props = Awaited<ReturnType<typeof listWaitingPledges>> & {
  slug: string
  /** Say whose link each came through, when looking at more than one member's. */
  showsMember: boolean
}

/** Pledges sent through links, to accept or decline. Shows nothing if there are none. */
export function WaitingPledges({ slug, showsMember, total, pledges }: Props) {
  if (total === 0) return null
  return (
    <Card>
      <CardHeader>
        <CardTitle>Waiting pledges</CardTitle>
        <CardDescription>
          {total} {total === 1 ? "pledge" : "pledges"} sent through {showsMember ? "members' links" : "a link"}. They
          count only after they are accepted.
          {total > pledges.length && ` Showing the oldest ${pledges.length}.`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead className="hidden lg:table-cell">Sent</TableHead>
              <TableHead className="text-right">Pledge</TableHead>
              <TableHead className="hidden w-0 sm:table-cell">
                <span className="sr-only">Decision</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pledges.map((p) => {
              const decision = (
                <PledgeDecision
                  slug={slug}
                  pledge={{ id: p.id, name: p.name, amount: formatAmount(p.amount) }}
                  existing={p.existing && p.existing.pledgeAmount}
                  canAccept={!p.elsewhere}
                />
              )
              return (
                <TableRow key={p.id}>
                  <TableCell className="wrap-anywhere whitespace-normal">
                    <span className="font-medium">{p.name}</span>
                    <span className="block whitespace-nowrap text-muted-foreground tabular-nums">
                      {formatPhone(p.phone)}
                    </span>
                    {showsMember && <span className="block text-muted-foreground">For {p.sentTo}</span>}
                    <span className="block text-muted-foreground lg:hidden">{formatTime(p.createdAt)}</span>
                    {p.existing && (
                      <span className="mt-1 block">
                        Already on the list as {p.existing.name}. Accepting changes their pledge from{" "}
                        {formatAmount(p.existing.pledgeAmount)} to {formatAmount(p.amount)}.
                      </span>
                    )}
                    {p.elsewhere && (
                      <span className="mt-1 block">
                        This number is already in the event, but not with your people. Ask someone who handles
                        contributions.
                      </span>
                    )}
                    {/* Phones have no room for the buttons beside the amount. */}
                    <div className="mt-2 sm:hidden">{decision}</div>
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground lg:table-cell">{formatTime(p.createdAt)}</TableCell>
                  <TableCell className="text-right align-top tabular-nums sm:align-middle">
                    {formatAmount(p.amount)}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">{decision}</TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  )
}
