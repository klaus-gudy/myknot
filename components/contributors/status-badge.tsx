import { Badge } from "@/components/ui/badge"
import type { PledgeStatus } from "@/lib/payments"

const VARIANTS = { Owed: "destructive", "Fully paid": "default", "No pledge": "outline" } as const

export function StatusBadge({ status }: { status: PledgeStatus }) {
  return <Badge variant={VARIANTS[status]}>{status}</Badge>
}
