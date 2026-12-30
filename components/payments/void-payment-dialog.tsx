"use client"

import { voidPayment } from "@/app/actions/payments"
import { tellMoved } from "@/components/moved-messages"
import { VoidMenu } from "@/components/void-menu"

/** `from`, `amount` and `time` are ready to show, so people can see which payment they are voiding. */
type Payment = { id: string; from: string; amount: string; time: string; voided: boolean }

/** The menu that voids a payment. Render it for voided payments too: see VoidMenu. */
export function VoidPaymentMenu({ slug, payment }: { slug: string; payment: Payment }) {
  return (
    <VoidMenu
      label={`Actions for ${payment.amount} from ${payment.from}, ${payment.time}`}
      what="payment"
      description={`${payment.amount} from ${payment.from}, recorded ${payment.time}.`}
      readers="contributions"
      voided={payment.voided}
      save={async (state, formData) => {
        const next = await voidPayment(slug, payment.id, state, formData)
        if (next?.status === "saved") tellMoved(payment.from, next.movedTo)
        return next
      }}
    />
  )
}
