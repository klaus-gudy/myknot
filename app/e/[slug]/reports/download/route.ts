import { getSession } from "@/lib/auth/session";
import { localTime } from "@/lib/dates";
import { getEventForMember } from "@/lib/events";
import { record } from "@/lib/history";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { toCsv, toExcel } from "@/lib/report-files";
import { loadReport, narrowedBy } from "@/lib/reports";

const TYPES = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv; charset=utf-8",
};

/** A report as a file, with the same filters in the address as its page. */
export async function GET(request: Request, { params }: RouteContext<"/e/[slug]/reports/download">) {
  const refused = new Response("Not found", { status: 404 });
  const session = await getSession();
  const access = session && (await getEventForMember((await params).slug, session.userId));
  if (!access || !can(access.me, "see_reports") || !can(access.me, "download_reports")) return refused;
  const { event, me } = access;

  const query = Object.fromEntries(new URL(request.url).searchParams);
  const format = query.format === "csv" ? "csv" : "xlsx";
  const found = await loadReport(event, me, query);
  // Never another report than the one asked for.
  if (!found || found.key !== query.report) return refused;

  const about = { event: event.name, narrowed: narrowedBy(found), made: new Date() };
  const file = format === "csv" ? toCsv(found.report, about) : toExcel(found.report, about);
  await record(prisma, {
    eventId: event.id,
    actorId: me.userId,
    kind: "report_downloaded",
    subject: found.report.title,
    changes: [
      { what: "File", after: format === "csv" ? "CSV" : "Excel" },
      { what: "Rows", after: String(found.report.rows.length) },
      ...(about.narrowed ? [{ what: "Only", after: about.narrowed }] : []),
    ],
  });
  return new Response(file, {
    headers: {
      "Content-Type": TYPES[format],
      "Content-Disposition": `attachment; filename="${event.slug}-${found.key}-${localTime(about.made).slice(0, 10)}.${format}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
