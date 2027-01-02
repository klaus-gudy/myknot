import Link from "next/link";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth-shell";
import { PasswordForm } from "@/components/auth/password-form";
import { validInviteFromParam } from "@/lib/invitations";

type Props = PageProps<"/forgot">;

export default function ForgotPage({ searchParams }: Props) {
  return (
    <AuthShell
      title="Choose a new password"
      description="A code is sent to your phone first, to make sure it is you."
      footer={
        <Link href="/login" className="font-medium text-foreground underline-offset-4 hover:underline">
          Back to log in
        </Link>
      }
    >
      <Suspense fallback={<div className="h-[118px]" />}>
        <ForgotBody searchParams={searchParams} />
      </Suspense>
    </AuthShell>
  );
}

async function ForgotBody({ searchParams }: Pick<Props, "searchParams">) {
  const invite = await validInviteFromParam((await searchParams).invite);
  return <PasswordForm inviteToken={invite?.token} />;
}
