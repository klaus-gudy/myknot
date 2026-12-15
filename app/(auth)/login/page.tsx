import Link from "next/link";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth-shell";
import { LoginForm } from "@/components/auth/login-form";
import { InviteSummary } from "@/components/invite/invite-summary";
import { validInviteFromParam } from "@/lib/invitations";

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <AuthShell
      title="Welcome back"
      footer={
        <Suspense fallback={<SignupLink />}>
          <SignupLinkForInvite searchParams={searchParams} />
        </Suspense>
      }
    >
      <Suspense fallback={<div className="h-[178px]" />}>
        <LoginBody searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}

type SearchParams = PageProps<"/login">["searchParams"];

async function LoginBody({ searchParams }: { searchParams: SearchParams }) {
  const invite = await validInviteFromParam((await searchParams).invite);

  if (!invite) return <LoginForm />;
  return (
    <div className="grid gap-6">
      <InviteSummary
        eventName={invite.invitation.event.name}
        roleName={invite.invitation.role?.name}
        inviterName={invite.invitation.invitedBy.name}
      />
      <LoginForm inviteToken={invite.token} />
    </div>
  );
}

async function SignupLinkForInvite({ searchParams }: { searchParams: SearchParams }) {
  const invite = await validInviteFromParam((await searchParams).invite);
  return <SignupLink invite={invite?.token} />;
}

function SignupLink({ invite }: { invite?: string }) {
  return (
    <>
      New here?{" "}
      <Link
        href={invite ? `/signup?invite=${invite}` : "/signup"}
        className="font-medium text-foreground underline-offset-4 hover:underline"
      >
        Create an account
      </Link>
    </>
  );
}
