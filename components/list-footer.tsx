import { PageSizeSelect } from "@/components/page-size-select"
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination"
import { PAGE_SIZES, listHref, pageNumbers } from "@/lib/list-params"

/** Under a long list: which rows are shown, how many per page, and the other pages. */
export function ListFooter({
  path,
  search,
  page,
  pageSize,
  pageCount,
  matches,
}: {
  path: string
  search: string
  page: number
  pageSize: number
  pageCount: number
  matches: number
}) {
  // Everything fits at the smallest size, so there is nothing to choose.
  if (matches <= PAGE_SIZES[0]) return null
  const href = (to: number) => listHref(path, { search, page: to, pageSize })
  const first = (page - 1) * pageSize + 1

  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 text-sm text-muted-foreground">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <span className="tabular-nums">
          {first}–{Math.min(page * pageSize, matches)} of {matches}
        </span>
        <span className="flex items-center gap-2">
          Rows per page
          <PageSizeSelect path={path} search={search} pageSize={pageSize} />
        </span>
      </div>
      {pageCount > 1 && (
        <Pagination className="mx-0 w-auto">
          <PaginationContent>
            {page > 1 && (
              <PaginationItem>
                <PaginationPrevious href={href(page - 1)} scroll={false} />
              </PaginationItem>
            )}
            {/* Phones have no room for every number. */}
            <PaginationItem className="px-2 tabular-nums sm:hidden">
              Page {page} of {pageCount}
            </PaginationItem>
            {pageNumbers(page, pageCount).map((n, i) => (
              <PaginationItem key={n === "gap" ? `gap-${i}` : n} className="hidden sm:block">
                {n === "gap" ? (
                  <PaginationEllipsis />
                ) : (
                  <PaginationLink
                    href={href(n)}
                    scroll={false}
                    isActive={n === page}
                    aria-label={`Page ${n}`}
                    className="tabular-nums"
                  >
                    {n}
                  </PaginationLink>
                )}
              </PaginationItem>
            ))}
            {page < pageCount && (
              <PaginationItem>
                <PaginationNext href={href(page + 1)} scroll={false} />
              </PaginationItem>
            )}
          </PaginationContent>
        </Pagination>
      )}
    </div>
  )
}
