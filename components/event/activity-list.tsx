import { Badge } from "@/components/ui/badge"
import { formatTime } from "@/lib/dates"
import type { ShownActivity } from "@/lib/history"

/** What was changed, by whom and when, latest first. Those after `newSince` are marked as new. */
export function ActivityList({ entries, newSince }: { entries: ShownActivity[]; newSince?: Date }) {
  return (
    <ul className="divide-y text-sm">
      {entries.map(({ id, title, who, createdAt, changes, reason }) => (
        <li key={id} className="grid gap-x-6 gap-y-1 py-3 first:pt-0 last:pb-0 sm:grid-cols-[1fr_auto]">
          <div className="min-w-0 wrap-anywhere">
            <p className="font-medium">
              {title} {newSince && createdAt > newSince && <Badge>New</Badge>}
            </p>
            {changes.map(({ what, before, after }) => (
              <p key={what} className="text-muted-foreground">
                {what}: {before && after ? <>{before} <span aria-label="to">→</span> {after}</> : (after ?? <s>{before}</s>)}
              </p>
            ))}
            {reason && <p>“{reason}”</p>}
          </div>
          <p className="text-muted-foreground sm:text-right">
            {who && <span className="sm:block">{who} <span className="sm:hidden">· </span></span>}
            {formatTime(createdAt)}
          </p>
        </li>
      ))}
    </ul>
  )
}
