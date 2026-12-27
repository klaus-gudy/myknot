import type { ReactNode } from "react"

export function PageHeading({ title, description }: { title: string; description?: ReactNode }) {
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
    </div>
  )
}

/** Stands in for a page that is mostly one table. */
export function TablePageSkeleton() {
  return (
    <div className="grid animate-pulse gap-6">
      <div className="h-7 w-48 rounded-md bg-muted" />
      <div className="h-96 rounded-xl bg-muted" />
    </div>
  )
}

export function PageSkeleton() {
  return (
    <div className="grid animate-pulse gap-6">
      <div className="h-7 w-48 rounded-md bg-muted" />
      <div className="grid gap-4 md:grid-cols-3">
        <div className="h-28 rounded-xl bg-muted" />
        <div className="h-28 rounded-xl bg-muted" />
        <div className="h-28 rounded-xl bg-muted" />
      </div>
    </div>
  )
}
