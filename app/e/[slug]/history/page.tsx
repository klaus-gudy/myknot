import { ActivityList } from "@/components/event/activity-list";
import { PageHeading } from "@/components/event/page-heading";
import { ListFilter } from "@/components/list-filter";
import { ListFooter } from "@/components/list-footer";
import { ListSearch } from "@/components/list-search";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireView } from "@/lib/event-context";
import { AREAS, pageOfHistory } from "@/lib/history";
import { listHref, readListParams } from "@/lib/list-params";

// The page before stays until this one is ready: see components/event/page-area.tsx.
export const instant = false;

export default async function HistoryPage({ params, searchParams }: PageProps<"/e/[slug]/history">) {
  const { slug } = await params;
  const { event } = await requireView(slug, "see_history");
  const query = await searchParams;
  const { search, page: asked, pageSize } = readListParams(query);
  const area = AREAS.find((name) => name === query.area);
  const { entries, total, matches, page, pageCount } = await pageOfHistory(event.id, { search, page: asked, pageSize }, area);

  const areaPath = (name?: string) => `/e/${event.slug}/history${name ? `?${new URLSearchParams({ area: name })}` : ""}`;
  const path = areaPath(area);
  const choice = (label: string, name?: string) => ({
    value: name ?? "all",
    label,
    href: listHref(areaPath(name), { search, page: 1, pageSize }),
  });

  return (
    <>
      <PageHeading title="History" description="Who changed what, and when." />
      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>{area ?? "All changes"}</CardTitle>
            <CardDescription aria-live="polite">
              {search && `${matches} of `}
              {total} {total === 1 ? "change" : "changes"}
            </CardDescription>
          </div>
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            <ListFilter label="What was changed" value={area ?? "all"} choices={[choice("All changes"), ...AREAS.map((name) => choice(name, name))]} />
            <ListSearch key={path} path={path} search={search} pageSize={pageSize} label="Search name or reason" />
          </div>
        </CardHeader>
        <CardContent>
          {entries.length === 0 ? (
            <p className="py-10 text-center text-sm wrap-anywhere text-muted-foreground">
              {search ? `No change matches “${search}”.` : "Nothing was changed here yet."}
            </p>
          ) : (
            <ActivityList entries={entries} />
          )}
          <ListFooter path={path} search={search} page={page} pageSize={pageSize} pageCount={pageCount} matches={matches} />
        </CardContent>
      </Card>
    </>
  );
}
