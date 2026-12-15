import Link from "next/link"
import type { ReactNode } from "react"

/** Centered card layout shared by signup, login and onboarding. */
export function AuthShell({
  eyebrow,
  title,
  description,
  children,
  footer,
}: {
  eyebrow?: string
  title: string
  description?: string
  children: ReactNode
  footer?: ReactNode
}) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center bg-muted/40 px-4 py-16">
      <Link href="/" className="mb-8 text-2xl font-semibold tracking-tight">
        myknot
      </Link>
      <div className="w-full max-w-sm rounded-2xl border bg-background p-6 shadow-sm sm:p-8">
        {eyebrow && (
          <p className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
            {eyebrow}
          </p>
        )}
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-2 text-sm text-muted-foreground">{description}</p>}
        <div className="mt-6">{children}</div>
      </div>
      {footer && <div className="mt-6 text-sm text-muted-foreground">{footer}</div>}
    </main>
  )
}
