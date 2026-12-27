import type { ReactNode } from "react"

export function PageHeading({ title, description }: { title: string; description?: ReactNode }) {
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
    </div>
  )
}

/** Stands in for a page while it loads. */
export function PageSkeleton() {
  return (
    <div className="grid animate-pulse gap-6">
      <div className="h-7 w-48 rounded-md bg-muted" />
      <div className="h-96 rounded-xl bg-muted" />
    </div>
  )
}
