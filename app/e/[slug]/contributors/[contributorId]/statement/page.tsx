import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { EventLink } from "@/components/event/page-area";
import { PrintButton } from "@/components/reports/report-tools";
import { ShareButton } from "@/components/reports/share-button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { localTime } from "@/lib/dates";
import { requirePersonView } from "@/lib/event-context";
import { formatAmount, formatPlainAmount } from "@/lib/money";
import { personFor } from "@/lib/payments";
import { formatPhone } from "@/lib/phone";
import { STATEMENT_WORDS, statementLines, statementText } from "@/lib/statement";

// The page before stays until this one is ready: see components/event/page-area.tsx.
export const instant = false;

const dayOf = (moment: Date) => localTime(moment).slice(0, 10).split("-").reverse().join("/");

export default async function StatementPage({ params }: PageProps<"/e/[slug]/contributors/[contributorId]/statement">) {
  const { slug, contributorId } = await params;
  const { event, me } = await requirePersonView(slug);
  const found = await personFor(me, event.id, contributorId);
  if (!found?.money) notFound();
  const { contributor, money } = found;
  const language = contributor.language ?? event.language;
  const words = STATEMENT_WORDS[language];
  const figures: [string, number][] = [
    [words.pledged, contributor.pledgeAmount],
    [words.paid, money.paid],
    money.extra > 0 ? [words.extra, money.extra] : [words.stillOwed, money.owed],
  ];

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4 print:hidden">
        <EventLink
          href={`/e/${event.slug}/contributors/${contributor.id}`}
          className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          {contributor.name}
        </EventLink>
        <div className="flex flex-wrap gap-2">
          <PrintButton />
          <ShareButton text={statementText(event.name, language, found)} />
        </div>
      </div>
      <Card className="mx-auto w-full max-w-2xl" lang={language.toLowerCase()}>
        <CardContent className="grid gap-6">
          <div className="flex flex-wrap justify-between gap-4 wrap-anywhere">
            <div>
              <h1 className="text-xl font-semibold">{words.title}</h1>
              <p>{event.name}</p>
            </div>
            <div className="text-sm sm:text-right">
              <p className="font-medium">{contributor.name}</p>
              {contributor.phone && <p>{formatPhone(contributor.phone)}</p>}
              <p className="text-muted-foreground">{dayOf(new Date())}</p>
            </div>
          </div>
          <dl className="grid gap-4 border-y py-4 sm:grid-cols-3">
            {figures.map(([label, amount]) => (
              <div key={label}>
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="text-lg font-semibold tabular-nums">{formatAmount(amount)}</dd>
              </div>
            ))}
          </dl>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="px-1 sm:px-2">{words.date}</TableHead>
                <TableHead className="px-1 sm:px-2">{words.what}</TableHead>
                <TableHead className="px-1 text-right sm:px-2">{words.amount}</TableHead>
                <TableHead className="px-1 text-right sm:px-2">{words.owed}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {statementLines(found).map((line, i) => (
                <TableRow key={i}>
                  <TableCell className="px-1 sm:px-2 tabular-nums">{dayOf(line.at)}</TableCell>
                  <TableCell className="px-1 sm:px-2 whitespace-normal">{words[line.what]}</TableCell>
                  <TableCell className="px-1 sm:px-2 text-right tabular-nums">{formatPlainAmount(line.amount)}</TableCell>
                  <TableCell className="px-1 sm:px-2 text-right tabular-nums">{formatPlainAmount(line.owed)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <p className="text-sm text-muted-foreground">
            {words.amounts} {money.paid > 0 && words.thanks}
          </p>
        </CardContent>
      </Card>
    </>
  );
}
