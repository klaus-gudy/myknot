import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth-shell";
import { CreateEventForm } from "@/components/events/create-event-form";
import { getSession } from "@/lib/auth/session";
import { listUserEvents } from "@/lib/events";

export default function OnboardingPage() {
  return (
    <AuthShell
      title="What's the name of your event?"
      description="You'll be its owner. You can invite your committee next."
      footer={
        <Suspense>
          <BackToEvents />
        </Suspense>
      }
    >
      <Suspense fallback={<div className="h-[118px]" />}>
        <RequireSession>
          <CreateEventForm />
        </RequireSession>
      </Suspense>
    </AuthShell>
  );
}

async function RequireSession({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  return children;
}

// Users who already belong to events can create another one, or go back.
async function BackToEvents() {
  const session = await getSession();
  if (!session) return null;
  const events = await listUserEvents(session.userId);
  if (events.length === 0) return null;
  return (
    <Link href={`/e/${events[0].slug}`} className="font-medium text-foreground underline-offset-4 hover:underline">
      ← Back to {events[0].name}
    </Link>
  );
}
