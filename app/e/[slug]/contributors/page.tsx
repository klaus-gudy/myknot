import { HandCoins } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { AddContributorDialog } from "@/components/contributors/add-contributor-dialog";
import { ContributorActions } from "@/components/contributors/contributor-actions";
import { PageHeading, TablePageSkeleton } from "@/components/event/page-heading";
import { ListFooter } from "@/components/list-footer";
import { ListSearch } from "@/components/list-search";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { editableContributors } from "@/lib/contributor-access";
import { pageOfContributors } from "@/lib/contributors";
import { requireContributorView } from "@/lib/event-context";
import { readListParams } from "@/lib/list-params";
import { formatAmount } from "@/lib/money";
import { formatPhone } from "@/lib/phone";

type Props = PageProps<"/e/[slug]/contributors">;

export default function ContributorsPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<TablePageSkeleton />}>
      <Contributors params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Contributors({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { slug } = await params;
  const { event, me, scope } = await requireContributorView(slug);
  const onlyOwn = scope !== "everyone";
  const editable = editableContributors(me);
  const { search, page: asked, pageSize } = readListParams(await searchParams);
  const found = await pageOfContributors(event.id, scope, { search, page: asked, pageSize });
  const { total, matches, page, pageCount } = found;
  const contributors = found.contributors.map((c) => ({ ...c, phone: c.phone && formatPhone(c.phone) }));
  const path = `/e/${event.slug}/contributors`;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageHeading
          title="Contributors"
          description={
            onlyOwn
              ? "The people you collect from, and what they've pledged and paid."
              : "People supporting this event and what they've pledged and paid."
          }
        />
        {editable && <AddContributorDialog slug={event.slug} />}
      </div>

      {total === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
            <div className="flex size-12 items-center justify-center rounded-full bg-muted">
              <HandCoins className="size-6 text-muted-foreground" />
            </div>
            <h2 className="font-medium">No contributors yet</h2>
            <p className="max-w-sm text-sm text-muted-foreground">
              {editable
                ? `Add the people ${onlyOwn ? "you collect from" : "supporting this event"} and what each of them has promised.`
                : "Contributors will show here once the treasurer adds them."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>{onlyOwn ? "Your people" : "All contributors"}</CardTitle>
              <CardDescription aria-live="polite">
                {search && `${matches} of `}
                {total} {total === 1 ? "person" : "people"}
              </CardDescription>
            </div>
            <ListSearch path={path} search={search} pageSize={pageSize} label="Search name or phone" />
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead className="hidden sm:table-cell">Phone</TableHead>
                  <TableHead className="text-right">Pledge</TableHead>
                  <TableHead className="hidden text-right lg:table-cell">Balance</TableHead>
                  {editable && (
                    <TableHead className="w-0">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {contributors.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5} className="py-10 text-center wrap-anywhere whitespace-normal text-muted-foreground">
                      No one matches “{search}”.
                    </TableCell>
                  </TableRow>
                )}
                {contributors.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="font-medium wrap-anywhere whitespace-normal">
                      <Link
                        href={`${path}/${c.id}`}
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
                    {editable && (
                      <TableCell>
                        {(editable === "everyone" || c.collectorId === editable.collectorId) && (
                          <ContributorActions slug={event.slug} contributor={c} />
                        )}
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <ListFooter
              path={path}
              search={search}
              page={page}
              pageSize={pageSize}
              pageCount={pageCount}
              matches={matches}
            />
          </CardContent>
        </Card>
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
