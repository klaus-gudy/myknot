import { Badge } from "@/components/ui/badge"
import { pledgeStatus, shareReceived } from "@/lib/payments"
import { cn } from "@/lib/utils"

const STYLES = {
  Paid: { badge: "bg-chart-4/15 text-success", bar: "bg-success" },
  Partial: { badge: "bg-chart-5/20 text-warning", bar: "bg-chart-5" },
  "Not paid": { badge: "bg-destructive/10 text-destructive", bar: "" },
}

/** Where someone stands with their pledge, over a bar of how much of it they have paid. */
export function PledgeProgress({ pledged, paid, owed }: { pledged: number; paid: number; owed: number }) {
  const status = pledgeStatus(pledged, paid)
  if (status === "No pledge") return <Badge variant="outline">{status}</Badge>

  // Money without a pledge leaves nothing to pay.
  const share = shareReceived(pledged, owed) ?? 100
  const { badge, bar } = STYLES[status]
  return (
    <span className="grid w-28 gap-1.5 max-lg:justify-items-end">
      <Badge variant="secondary" className={badge}>
        {status}
        {status === "Partial" && <span className="sr-only">, {share}%</span>}
      </Badge>
      <span aria-hidden className="block h-1 w-full overflow-hidden rounded-full bg-muted">
        {/* Even a small first payment can be seen. */}
        {paid > 0 && <span className={cn("block h-full min-w-1 rounded-full", bar)} style={{ width: `${share}%` }} />}
      </span>
    </span>
  )
}
