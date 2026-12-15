import Link from "next/link";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth-shell";
import { SignupForm } from "@/components/auth/signup-form";
import { InviteSummary } from "@/components/invite/invite-summary";
import { validInviteFromParam } from "@/lib/invitations";

export default function SignupPage({ searchParams }: PageProps<"/signup">) {
  return (
    <AuthShell
      title="Create your account"
      footer={
        <Suspense fallback={<LoginLink />}>
          <LoginLinkForInvite searchParams={searchParams} />
        </Suspense>
      }
    >
      <Suspense fallback={<div className="h-[318px]" />}>
        <SignupBody searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}

type SearchParams = PageProps<"/signup">["searchParams"];

async function SignupBody({ searchParams }: { searchParams: SearchParams }) {
  const invite = await validInviteFromParam((await searchParams).invite);

  if (!invite) {
    return (
      <div className="grid gap-6">
        <p className="-mt-4 text-sm text-muted-foreground">You&apos;ll name your event in the next step.</p>
        <SignupForm />
      </div>
    );
  }
  return (
    <div className="grid gap-6">
      <InviteSummary
        eventName={invite.invitation.event.name}
        roleName={invite.invitation.role?.name}
        inviterName={invite.invitation.invitedBy.name}
      />
      <SignupForm inviteToken={invite.token} />
    </div>
  );
}

async function LoginLinkForInvite({ searchParams }: { searchParams: SearchParams }) {
  const invite = await validInviteFromParam((await searchParams).invite);
  return <LoginLink invite={invite?.token} />;
}

function LoginLink({ invite }: { invite?: string }) {
  return (
    <>
      Already have an account?{" "}
      <Link
        href={invite ? `/login?invite=${invite}` : "/login"}
        className="font-medium text-foreground underline-offset-4 hover:underline"
      >
        Log in
      </Link>
    </>
  );
}
