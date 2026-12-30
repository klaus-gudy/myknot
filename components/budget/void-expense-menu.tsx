"use client"

import { voidExpense } from "@/app/actions/budget"
import { VoidMenu } from "@/components/void-menu"

/** The menu that voids spending. Render it for voided ones too: see VoidMenu. */
export function VoidExpenseMenu({
  slug,
  expense,
}: {
  slug: string
  /** `on`, `amount` and `time` are ready to show. */
  expense: { id: string; on: string; amount: string; time: string; voided: boolean }
}) {
  return (
    <VoidMenu
      label={`Actions for ${expense.amount} spent ${expense.time}`}
      what="spending"
      description={`${expense.amount} on ${expense.on}, recorded ${expense.time}.`}
      readers="the budget"
      voided={expense.voided}
      save={voidExpense.bind(null, slug, expense.id)}
    />
  )
}
