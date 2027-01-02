import { getSession } from "@/lib/auth/session";
import { getEventForMember } from "@/lib/events";
import { countNewNotices } from "@/lib/notices";

/** How many notices are new, for the bell. */
export async function GET(_request: Request, { params }: RouteContext<"/e/[slug]/notices/count">) {
  const session = await getSession();
  const access = session && (await getEventForMember((await params).slug, session.userId));
  if (!access) return Response.json(null, { status: 404 });
  return Response.json(await countNewNotices(access.event.id, access.me), { headers: { "Cache-Control": "no-store" } });
}
