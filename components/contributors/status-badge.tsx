import { Badge } from "@/components/ui/badge"
import type { PledgeStatus } from "@/lib/payments"

const VARIANTS = { "Fully paid": "default", "No pledge": "outline" } as const

/** Nothing for those who still owe: their balance says so. */
export function StatusBadge({ status }: { status: PledgeStatus }) {
  if (status === "Owed") return null
  return <Badge variant={VARIANTS[status]}>{status}</Badge>
}
