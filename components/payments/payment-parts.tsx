import { VoidPaymentDialog } from "@/components/payments/void-payment-dialog"
import { Badge } from "@/components/ui/badge"
import { formatDay, formatTime } from "@/lib/dates"
import type { PaymentMethod } from "@/lib/generated/prisma/client"
import { formatAmount } from "@/lib/money"
import { PAYMENT_METHOD_LABELS } from "@/lib/payment-methods"
import { cn } from "@/lib/utils"

// How one payment looks, the same on the Payments page and on a contributor's own page.

type Payment = {
  id: string
  amount: number
  receivedOn: Date
  method: PaymentMethod
  reference: string | null
  voidedAt: Date | null
  voidReason: string | null
  voidedBy: { name: string | null } | null
}

export function howPaid({ method, reference }: Pick<Payment, "method" | "reference">) {
  return [PAYMENT_METHOD_LABELS[method], reference].filter(Boolean).join(" · ")
}

/** The day it was received, crossed out if it was voided. */
export function PaymentDay({ payment }: { payment: Payment }) {
  return (
    <span className="flex flex-wrap items-center gap-x-2">
      <span className={cn(payment.voidedAt && "line-through")}>{formatDay(payment.receivedOn)}</span>
      {payment.voidedAt && <Badge variant="secondary">Voided</Badge>}
    </span>
  )
}

/** Who voided it, when and why. Nothing for a payment that counts. */
export function VoidNote({ payment }: { payment: Payment }) {
  if (!payment.voidedAt) return null
  return (
    <span className="block text-muted-foreground">
      Voided by {payment.voidedBy?.name ?? "—"}, {formatTime(payment.voidedAt)}: {payment.voidReason}
    </span>
  )
}

/** The amount, with a Void button for those who may. `from` is the contributor's name. */
export function PaymentAmount({
  slug,
  payment,
  from,
  canVoid,
}: {
  slug: string
  payment: Payment
  from: string
  canVoid: boolean
}) {
  const amount = formatAmount(payment.amount)
  return (
    <div className="flex flex-col items-end gap-1 tabular-nums lg:flex-row-reverse lg:items-center lg:gap-3">
      <span className={cn(payment.voidedAt && "text-muted-foreground line-through")}>{amount}</span>
      {canVoid && (
        <VoidPaymentDialog
          slug={slug}
          payment={{ id: payment.id, from, amount, day: formatDay(payment.receivedOn), voided: payment.voidedAt !== null }}
        />
      )}
    </div>
  )
}
