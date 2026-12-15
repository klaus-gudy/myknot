import { HandCoins } from "lucide-react";
import { Suspense } from "react";
import { PageHeading, PageSkeleton } from "@/components/event/page-heading";
import { Card, CardContent } from "@/components/ui/card";
import { getEventContext } from "@/lib/event-context";

export default function ContributorsPage({ params }: PageProps<"/e/[slug]/contributors">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Contributors params={params} />
    </Suspense>
  );
}

async function Contributors({ params }: { params: PageProps<"/e/[slug]/contributors">["params"] }) {
  const { slug } = await params;
  // Access check only: contributors are not stored yet.
  await getEventContext(slug);

  return (
    <>
      <PageHeading title="Contributors" description="People supporting this event and what they've pledged." />
      <Card>
        <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
          <div className="flex size-12 items-center justify-center rounded-full bg-muted">
            <HandCoins className="size-6 text-muted-foreground" />
          </div>
          <h2 className="font-medium">No contributors yet</h2>
          <p className="max-w-sm text-sm text-muted-foreground">
            Contributors and their pledges will show here once tracking contributions is set up.
          </p>
        </CardContent>
      </Card>
    </>
  );
}
