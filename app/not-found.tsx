import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth-shell";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = { title: "Page not found · myknot" };

// Also shown to people who may not see a page. The words are the same for both,
// so they never tell someone that a page exists.
export default function NotFound() {
  return (
    <AuthShell
      title="Page not found"
      description="This page doesn't exist, or you don't have access to it. If someone sent you here, ask them to check."
    >
      <Link href="/" className={buttonVariants({ className: "w-full" })}>
        Back to myknot
      </Link>
    </AuthShell>
  );
}
