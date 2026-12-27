import { VoidPaymentDialog } from "@/components/payments/void-payment-dialog"
import { Badge } from "@/components/ui/badge"
import { formatTime } from "@/lib/dates"
import { formatAmount } from "@/lib/money"
import { cn } from "@/lib/utils"

// How one payment looks, the same on the Payments page and on a contributor's own page.

type Payment = {
  id: string
  amount: number
  createdAt: Date
  recordedBy: { name: string | null } | null
  voidedAt: Date | null
  voidReason: string | null
  voidedBy: { name: string | null } | null
}

/** Who recorded it and when, and the same for voiding it if someone did. */
export function RecordedBy({ payment }: { payment: Payment }) {
  return (
    <>
      <span className="block">{payment.recordedBy?.name ?? "—"}</span>
      <span className="block whitespace-nowrap text-muted-foreground">{formatTime(payment.createdAt)}</span>
      {payment.voidedAt && (
        <span className="mt-1 block text-muted-foreground">
          <Badge variant="secondary">Voided</Badge> by {payment.voidedBy?.name ?? "—"}, {formatTime(payment.voidedAt)}:{" "}
          {payment.voidReason}
        </span>
      )}
    </>
  )
}

/** The amount, crossed out if it was voided. */
export function PaymentAmount({ payment }: { payment: Payment }) {
  return (
    <span className={cn("tabular-nums", payment.voidedAt && "text-muted-foreground line-through")}>
      {formatAmount(payment.amount)}
    </span>
  )
}

/** The Void button, for those who may. `from` is the contributor's name. */
export function VoidButton({ slug, payment, from }: { slug: string; payment: Payment; from: string }) {
  return (
    <VoidPaymentDialog
      slug={slug}
      payment={{
        id: payment.id,
        from,
        amount: formatAmount(payment.amount),
        time: formatTime(payment.createdAt),
        voided: payment.voidedAt !== null,
      }}
    />
  )
}
