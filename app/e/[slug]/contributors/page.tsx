import { HandCoins } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { AddContributorDialog } from "@/components/contributors/add-contributor-dialog";
import { ContributorActions } from "@/components/contributors/contributor-actions";
import { Figure } from "@/components/contributors/figure";
import { PageHeading, PageSkeleton } from "@/components/event/page-heading";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { listContributors } from "@/lib/contributors";
import { requireEventPermission } from "@/lib/event-context";
import { formatAmount } from "@/lib/money";
import { can } from "@/lib/permissions";

export default function ContributorsPage({ params }: PageProps<"/e/[slug]/contributors">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Contributors params={params} />
    </Suspense>
  );
}

async function Contributors({ params }: { params: PageProps<"/e/[slug]/contributors">["params"] }) {
  const { slug } = await params;
  const { event, me } = await requireEventPermission(slug, "contributions.view");
  const canRecord = can(me, "contributions.record");
  const { contributors, totalPledged, totalReceived, totalOwed } = await listContributors(event.id);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageHeading title="Contributors" description="People supporting this event and what they've pledged and paid." />
        {canRecord && <AddContributorDialog slug={event.slug} />}
      </div>

      {contributors.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
            <div className="flex size-12 items-center justify-center rounded-full bg-muted">
              <HandCoins className="size-6 text-muted-foreground" />
            </div>
            <h2 className="font-medium">No contributors yet</h2>
            <p className="max-w-sm text-sm text-muted-foreground">
              {canRecord
                ? "Add the people supporting this event and what each of them has promised."
                : "Contributors will show here once the treasurer adds them."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-3">
            <Figure label="Total pledged" value={formatAmount(totalPledged)} />
            <Figure label="Received" value={formatAmount(totalReceived)} />
            <Figure label="Still expected" value={formatAmount(totalOwed)} />
          </div>
          <Card>
            <CardHeader>
              <CardTitle>Contributors</CardTitle>
              <CardDescription>
                {contributors.length} {contributors.length === 1 ? "person" : "people"}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead className="hidden sm:table-cell">Phone</TableHead>
                    <TableHead className="text-right">Pledge</TableHead>
                    <TableHead className="hidden text-right lg:table-cell">Balance</TableHead>
                    {canRecord && (
                      <TableHead className="w-0">
                        <span className="sr-only">Actions</span>
                      </TableHead>
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {contributors.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell className="font-medium wrap-anywhere whitespace-normal">
                        <Link
                          href={`/e/${event.slug}/contributors/${c.id}`}
                          className="underline-offset-4 hover:underline"
                        >
                          {c.name}
                        </Link>
                        {/* On phones the number sits under the name, so the pledge and menu fit. */}
                        {c.phone && (
                          <span className="block font-normal whitespace-nowrap text-muted-foreground tabular-nums sm:hidden">
                            {c.phone}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="hidden text-muted-foreground tabular-nums sm:table-cell">
                        {c.phone ?? "—"}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {c.pledgeAmount > 0 ? (
                          formatAmount(c.pledgeAmount)
                        ) : (
                          <span className="text-muted-foreground">Not yet</span>
                        )}
                        <span className="block whitespace-normal text-muted-foreground lg:hidden">{balanceText(c)}</span>
                      </TableCell>
                      <TableCell className="hidden text-right text-muted-foreground tabular-nums lg:table-cell">
                        {balanceText(c) ?? "—"}
                      </TableCell>
                      {canRecord && (
                        <TableCell>
                          <ContributorActions slug={event.slug} contributor={c} />
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </>
      )}
    </>
  );
}

/** Where someone stands, or null if they have neither pledged nor paid. */
function balanceText({ pledgeAmount, owed, extra }: { pledgeAmount: number; owed: number; extra: number }) {
  if (owed > 0) return `${formatAmount(owed)} owed`;
  if (extra > 0) return `${formatAmount(extra)} extra`;
  return pledgeAmount > 0 ? "Paid in full" : null;
}
