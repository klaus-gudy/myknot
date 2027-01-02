import { Download } from "lucide-react";
import { PageHeading } from "@/components/event/page-heading";
import { ListFilter } from "@/components/list-filter";
import { DateRange, PrintButton } from "@/components/reports/report-tools";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDay, formatTime, localTime } from "@/lib/dates";
import { requireView } from "@/lib/event-context";
import { formatPlainAmount } from "@/lib/money";
import { can } from "@/lib/permissions";
import { REPORTS, loadReport, narrowedBy, type Cell, type Column } from "@/lib/reports";
import { cn } from "@/lib/utils";

// The page before stays until this one is ready: see components/event/page-area.tsx.
export const instant = false;

const isNumber = ({ kind }: Column) => kind === "amount" || kind === "count";

function show(value: Cell, kind: Column["kind"]) {
  if (value === null) return "";
  if (typeof value === "number") return formatPlainAmount(value);
  if (typeof value === "string") return value;
  return kind === "day" ? formatDay(new Date(`${localTime(value).slice(0, 10)}T00:00:00Z`)) : formatTime(value);
}

export default async function ReportsPage({ params, searchParams }: PageProps<"/e/[slug]/reports">) {
  const { slug } = await params;
  const { event, me } = await requireView(slug, "see_reports");
  const found = await loadReport(event, me, await searchParams);
  const path = `/e/${event.slug}/reports`;

  if (!found) {
    return (
      <>
        <PageHeading title="Reports" />
        <Card>
          <CardContent className="py-16 text-center text-sm text-muted-foreground">
            There is no report about what you may see. Ask the owner for more permissions.
          </CardContent>
        </Card>
      </>
    );
  }

  const { key, keys, report, dates, groups, statuses, chosen } = found;
  const { columns, rows, totals, facts } = report;
  const hrefWith = (change: Partial<typeof chosen>) =>
    `${path}?${new URLSearchParams(Object.entries({ report: key, ...chosen, ...change }).flatMap(([k, v]) => (v ? [[k, v]] : [])))}`;
  const here = hrefWith({});
  const fileHref = (format: string) => `${here.replace(path, `${path}/download`)}&format=${format}`;
  const narrowed = narrowedBy(found);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="hidden font-medium print:block">{event.name}</p>
          <PageHeading title={`Report: ${report.title}`} description={report.description} />
          <p className="hidden text-sm print:block">{narrowed}</p>
        </div>
        {can(me, "download_reports") && (
          <div className="flex flex-wrap gap-2 print:hidden">
            <a href={fileHref("xlsx")} download className={buttonVariants()}>
              <Download />
              Excel
            </a>
            <a href={fileHref("csv")} download className={buttonVariants({ variant: "outline" })}>
              <Download />
              CSV
            </a>
            <PrintButton />
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2 print:hidden">
        <ListFilter
          label="Report"
          value={key}
          choices={keys.map((k) => ({ value: k, label: REPORTS[k].title, href: `${path}?report=${k}` }))}
        />
        {groups.length > 0 && (
          <ListFilter
            label="Group"
            value={chosen.group ?? "any"}
            choices={[
              { value: "any", label: "All groups", href: hrefWith({ group: undefined }) },
              ...groups.map((g) => ({ value: g.id, label: g.name, href: hrefWith({ group: g.id }) })),
            ]}
          />
        )}
        {statuses && (
          <ListFilter
            label="Status"
            value={chosen.status ?? "any"}
            choices={[
              { value: "any", label: "Any status", href: hrefWith({ status: undefined }) },
              ...Object.entries(statuses).map(([value, label]) => ({ value, label, href: hrefWith({ status: value }) })),
            ]}
          />
        )}
        {dates && <DateRange key={key} path={here} label={dates} from={chosen.from} to={chosen.to} />}
      </div>

      {facts.length > 0 && (
        <Card>
          <CardContent>
            <dl className="grid gap-x-10 gap-y-2 text-sm sm:grid-cols-2">
              {facts.map(({ label, value }) => (
                <div key={label} className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="font-medium tabular-nums">{show(value, "amount")}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{report.title}</CardTitle>
          <CardDescription>
            {key !== "summary" && `${rows.length} ${rows.length === 1 ? "row" : "rows"} · `}Amounts in TZS
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                {columns.map((column) => (
                  <TableHead key={column.title} className={cn(isNumber(column) && "text-right")}>
                    {column.title}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={columns.length} className="py-10 text-center text-muted-foreground">
                    Nothing here.
                  </TableCell>
                </TableRow>
              )}
              {rows.map((row, r) => (
                <TableRow key={r}>
                  {row.map((value, c) => (
                    <ReportCell key={c} value={value} column={columns[c]} first={c === 0} />
                  ))}
                </TableRow>
              ))}
            </TableBody>
            {totals && rows.length > 0 && (
              <TableFooter>
                <TableRow>
                  {totals.map((value, c) => (
                    <ReportCell key={c} value={value} column={columns[c]} first={c === 0} isTotal />
                  ))}
                </TableRow>
              </TableFooter>
            )}
          </Table>
        </CardContent>
      </Card>
    </>
  );
}

function ReportCell({ value, column, first, isTotal }: { value: Cell; column: Column; first: boolean; isTotal?: boolean }) {
  return (
    <TableCell className={cn(isNumber(column) && "text-right tabular-nums", first && "font-medium", column.kind === "text" && "max-w-60 min-w-28 break-words whitespace-normal")}>
      {show(value, isTotal && typeof value === "string" ? "text" : column.kind)}
    </TableCell>
  );
}
