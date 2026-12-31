import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth-shell";
import { PledgeForm } from "@/components/pledges/pledge-form";
import { findLink } from "@/lib/pledges";

export const metadata: Metadata = {
  title: "Make a pledge",
  description: "Promise an amount for the event. You don't need an account.",
  robots: { index: false, follow: false },
};

type Props = PageProps<"/p/[code]">;

/** Open to anyone with the link. Shows only whose link it is, never who has pledged. */
export default function PledgePage({ params }: Props) {
  return (
    <Suspense
      fallback={
        <AuthShell title="Opening the link…">
          <div className="h-24" />
        </AuthShell>
      }
    >
      <Pledge params={params} />
    </Suspense>
  );
}

async function Pledge({ params }: Pick<Props, "params">) {
  const { code } = await params;
  const link = await findLink(code);
  if (!link) {
    return (
      <AuthShell title="This link isn't working">
        <p className="text-sm text-muted-foreground">Ask the person who sent it for a new one.</p>
      </AuthShell>
    );
  }
  if (!link.open) {
    return (
      <AuthShell eyebrow="Make a pledge" title={link.eventName}>
        <p className="text-sm text-muted-foreground">
          This wedding isn&apos;t collecting pledges any more. Thank you for wanting to help.
        </p>
      </AuthShell>
    );
  }
  const collector = link.memberName ?? "the committee";
  return (
    <AuthShell
      eyebrow="Make a pledge"
      title={link.eventName}
      description={`Your pledge goes to ${collector}. You don't pay anything here.`}
    >
      <PledgeForm code={code} collector={collector} />
    </AuthShell>
  );
}
