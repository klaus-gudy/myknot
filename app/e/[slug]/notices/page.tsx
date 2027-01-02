import { ActivityList } from "@/components/event/activity-list";
import { NoticesSeen } from "@/components/event/notice-bell";
import { PageHeading } from "@/components/event/page-heading";
import { ListFooter } from "@/components/list-footer";
import { Card, CardContent } from "@/components/ui/card";
import { getEventContext } from "@/lib/event-context";
import { readListParams } from "@/lib/list-params";
import { pageOfNotices } from "@/lib/notices";

// The page before stays until this one is ready: see components/event/page-area.tsx.
export const instant = false;

export default async function NoticesPage({ params, searchParams }: PageProps<"/e/[slug]/notices">) {
  const { slug } = await params;
  const { event, me } = await getEventContext(slug);
  const { page: asked, pageSize } = readListParams(await searchParams);
  const { entries, matches, page, pageCount, newSince } = await pageOfNotices(event.id, me, { page: asked, pageSize });

  return (
    <>
      <PageHeading title="Notices" description="Pledges and payments that others recorded, and how far the goal is." />
      {page === 1 && entries[0] && <NoticesSeen slug={event.slug} until={entries[0].createdAt.getTime()} />}
      <Card>
        <CardContent>
          {entries.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">Nothing yet.</p>
          ) : (
            <ActivityList entries={entries} newSince={newSince} />
          )}
          <ListFooter
            path={`/e/${event.slug}/notices`}
            search=""
            page={page}
            pageSize={pageSize}
            pageCount={pageCount}
            matches={matches}
          />
        </CardContent>
      </Card>
    </>
  );
}
