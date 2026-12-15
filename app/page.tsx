import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { buttonVariants } from "@/components/ui/button";
import { getSession } from "@/lib/auth/session";
import { prisma } from "@/lib/prisma";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center bg-muted/40 px-4 py-16 text-center">
      <h1 className="text-5xl font-semibold tracking-tight">myknot</h1>
      <p className="mt-4 max-w-sm text-muted-foreground">
        Plan your event together with your committee, all in one place.
      </p>
      <Suspense fallback={<div className="mt-8 h-10" />}>
        <SignedInRedirect />
      </Suspense>
    </main>
  );
}

// Signed-in users go straight to their active event, or to onboarding if they
// have none yet. Everyone else sees the sign-up and log-in links.
async function SignedInRedirect() {
  const session = await getSession();
  if (!session) {
    return (
      <div className="mt-8 flex gap-3">
        <Link href="/signup" className={buttonVariants({ size: "lg", className: "h-10 px-5" })}>
          Get started
        </Link>
        <Link
          href="/login"
          className={buttonVariants({ variant: "outline", size: "lg", className: "h-10 px-5" })}
        >
          Log in
        </Link>
      </div>
    );
  }

  const membership = await prisma.membership.findFirst({
    where: {
      userId: session.userId,
      status: "ACTIVE",
      ...(session.activeEventId ? { eventId: session.activeEventId } : {}),
    },
    orderBy: { joinedAt: "desc" },
    select: { event: { select: { slug: true } } },
  });

  redirect(membership ? `/e/${membership.event.slug}` : "/onboarding");
}
