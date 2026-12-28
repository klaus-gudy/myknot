import Link from "next/link"
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react"
import { nextSort, sortedHref, type ContributorSort, type SortColumn } from "@/lib/contributor-sort"
import { listHref } from "@/lib/list-params"
import { cn } from "@/lib/utils"

const describe = ({ by, descending }: ContributorSort) =>
  by === "name" ? (descending ? "Z to A" : "A to Z") : descending ? "largest first" : "smallest first"

/** A column's heading that changes the order of the list at `path`, starting again from its first page. */
export function SortHeading({
  path,
  sort,
  by,
  title,
  search,
  pageSize,
  className,
}: {
  /** The list's address without its order. */
  path: string
  sort: ContributorSort | null
  by: SortColumn
  title: string
  search: string
  pageSize: number
  className?: string
}) {
  const next = nextSort(sort, by)
  const active = sort?.by === by ? sort : null
  const Icon = !active ? ChevronsUpDown : active.descending ? ArrowDown : ArrowUp

  return (
    <Link
      href={listHref(sortedHref(path, next), { search, page: 1, pageSize })}
      scroll={false}
      aria-label={`${title}${active ? `, sorted ${describe(active)}` : ""}. Sort ${next ? describe(next) : "newest first"}`}
      className={cn("inline-flex items-center gap-1 rounded-sm py-1 hover:underline underline-offset-4", className)}
    >
      {title}
      <Icon className={cn("size-3.5", !active && "text-muted-foreground")} />
    </Link>
  )
}

/** What a heading cell tells screen readers about the order. */
export function ariaSort(sort: ContributorSort | null, by: SortColumn) {
  if (sort?.by !== by) return undefined
  return sort.descending ? "descending" : "ascending"
}
