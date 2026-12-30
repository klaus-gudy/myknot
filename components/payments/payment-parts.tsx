import { VoidPaymentMenu } from "@/components/payments/void-payment-dialog"
import { VoidedBadge } from "@/components/payments/voided-badge"
import { formatTime } from "@/lib/dates"
import { formatAmount } from "@/lib/money"
import { cn } from "@/lib/utils"

// How one payment looks, the same on the Payments page and on a contributor's own page.
// Spending on a budget item has the same amount and "recorded by".

type Payment = {
  id: string
  amount: number
  /** Only payments have this. */
  completesPledge?: boolean
  createdAt: Date
  recordedBy: { name: string | null } | null
  voidedAt: Date | null
  voidReason: string | null
  voidedBy: { name: string | null } | null
}

/** Who recorded it and when, with the badge beside the name if it was voided. */
export function RecordedBy({ payment }: { payment: Payment }) {
  return (
    <>
      <span className="block">
        {payment.recordedBy?.name ?? "—"} <VoidedMark payment={payment} />
      </span>
      <span className="block whitespace-nowrap text-muted-foreground">{formatTime(payment.createdAt)}</span>
    </>
  )
}

/** The badge of a voided payment, which opens who voided it and why. Nothing for the others. */
function VoidedMark({ payment }: { payment: Payment }) {
  if (!payment.voidedAt) return null
  return (
    <VoidedBadge
      amount={formatAmount(payment.amount)}
      by={payment.voidedBy?.name ?? "—"}
      time={formatTime(payment.voidedAt)}
      reason={payment.voidReason ?? "—"}
    />
  )
}

/** The amount: crossed out if it was voided, and green if it completed the pledge. */
export function PaymentAmount({ payment }: { payment: Payment }) {
  return (
    <span
      className={cn(
        "tabular-nums",
        payment.voidedAt && "text-muted-foreground line-through",
        payment.completesPledge && "text-success"
      )}
    >
      {formatAmount(payment.amount)}
      {payment.voidedAt && <span className="sr-only">, voided</span>}
      {payment.completesPledge && <span className="sr-only">, completed the pledge</span>}
    </span>
  )
}

/** The three-dot menu with Void in it, for those who may. `from` is the contributor's name. */
export function PaymentActions({ slug, payment, from }: { slug: string; payment: Payment; from: string }) {
  return (
    <VoidPaymentMenu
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
