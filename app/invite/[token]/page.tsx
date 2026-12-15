import Link from "next/link";
import { Suspense } from "react";
import { logoutToInvite } from "@/app/actions/auth";
import { acceptInvitation, declineInvitation } from "@/app/actions/invitations";
import { AuthShell } from "@/components/auth-shell";
import { InviteSummary } from "@/components/invite/invite-summary";
import { SubmitButton } from "@/components/submit-button";
import { buttonVariants } from "@/components/ui/button";
import { getSession } from "@/lib/auth/session";
import { findInvitationByToken, maskPhone } from "@/lib/invitations";
import { prisma } from "@/lib/prisma";

export default function InvitePage({ params }: PageProps<"/invite/[token]">) {
  return (
    <Suspense
      fallback={
        <AuthShell title="Opening your invite…">
          <div className="h-24" />
        </AuthShell>
      }
    >
      <Invite params={params} />
    </Suspense>
  );
}

const ENDED: Record<string, { title: string; text: string }> = {
  expired: { title: "This invite has expired", text: "Ask the person who invited you to send a new link." },
  revoked: { title: "This invite was cancelled", text: "Ask the person who invited you to send a new link." },
  declined: { title: "You declined this invite", text: "If that was a mistake, ask for a new link." },
  accepted: { title: "This invite was already used", text: "Log in to open the event." },
};

async function Invite({ params }: { params: PageProps<"/invite/[token]">["params"] }) {
  const { token } = await params;
  const [invitation, session] = await Promise.all([findInvitationByToken(token), getSession()]);

  if (!invitation) {
    return (
      <AuthShell title="This invite link isn't valid" description="Check that you opened the whole link, or ask for a new one.">
        <HomeLink />
      </AuthShell>
    );
  }

  const summary = (
    <InviteSummary
      eventName={invitation.event.name}
      roleName={invitation.role?.name}
      inviterName={invitation.invitedBy.name}
    />
  );

  if (invitation.state !== "valid") {
    // The invitee who already joined just needs a way in. Only for their own
    // invite: anyone else gets the plain "ended" message.
    const isMember =
      session &&
      session.user.phone === invitation.phone &&
      (await prisma.membership.findFirst({
        where: { eventId: invitation.eventId, userId: session.userId, status: "ACTIVE" },
        select: { id: true },
      }));
    if (isMember) {
      return (
        <AuthShell title="You're already a member" description={`You're part of ${invitation.event.name}.`}>
          <Link href={`/e/${invitation.event.slug}`} className={buttonVariants({ className: "h-10 w-full" })}>
            Open event
          </Link>
        </AuthShell>
      );
    }
    const ended = ENDED[invitation.state];
    return (
      <AuthShell title={ended.title} description={ended.text}>
        <HomeLink />
      </AuthShell>
    );
  }

  if (!session) {
    return (
      <AuthShell title="You're invited" description={`This invite is for the number ${maskPhone(invitation.phone)}.`}>
        <div className="grid gap-6">
          {summary}
          <div className="grid gap-2">
            <Link href={`/signup?invite=${token}`} className={buttonVariants({ className: "h-10" })}>
              Create an account to join
            </Link>
            <Link href={`/login?invite=${token}`} className={buttonVariants({ variant: "outline", className: "h-10" })}>
              I already have an account
            </Link>
          </div>
        </div>
      </AuthShell>
    );
  }

  if (session.user.phone !== invitation.phone) {
    return (
      <AuthShell
        title="This invite is for another number"
        description={`It was sent to ${maskPhone(invitation.phone)}, but you're signed in as ${maskPhone(session.user.phone)}.`}
      >
        <div className="grid gap-6">
          {summary}
          <form action={logoutToInvite.bind(null, token)}>
            <SubmitButton className="h-10 w-full" pendingText="Logging out…">
              Log out and switch account
            </SubmitButton>
          </form>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="You're invited">
      <div className="grid gap-6">
        {summary}
        <div className="grid gap-2">
          <form action={acceptInvitation.bind(null, token)} className="grid">
            <SubmitButton className="h-10" pendingText="Joining…">
              Accept and join
            </SubmitButton>
          </form>
          <form action={declineInvitation.bind(null, token)} className="grid">
            <SubmitButton variant="ghost" className="h-10" pendingText="Declining…">
              Decline
            </SubmitButton>
          </form>
        </div>
      </div>
    </AuthShell>
  );
}

function HomeLink() {
  return (
    <Link href="/" className={buttonVariants({ variant: "outline", className: "h-10 w-full" })}>
      Go to myknot
    </Link>
  );
}
