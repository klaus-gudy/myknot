"use client"

import { useActionState, useState } from "react"
import { recordExpense, type ExpenseFormState } from "@/app/actions/budget"
import { FormField } from "@/components/form-field"
import { NativeSelect } from "@/components/native-select"
import { Button } from "@/components/ui/button"
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { FieldError } from "@/components/ui/field"
import { Label } from "@/components/ui/label"
import { newSubmissionId } from "@/lib/submission-id"

export type ItemChoice = { id: string; name: string }

/** Records money spent. With one item there is nothing to choose. Put it inside a DialogContent, with a new key each time. */
export function ExpenseForm({ slug, items, onSaved }: { slug: string; items: ItemChoice[]; onSaved: () => void }) {
  // One id for as long as the dialog is open, so it can save only once.
  const [submissionId] = useState(newSubmissionId)
  const [state, action, pending] = useActionState<ExpenseFormState, FormData>(async (previous, formData) => {
    const next = await recordExpense(slug, submissionId, previous, formData)
    if (next?.status === "saved") onSaved()
    return next
  }, undefined)
  const failed = state?.status === "error" ? state : undefined
  const only = items.length === 1 ? items[0] : undefined

  return (
    <form action={action}>
      <DialogHeader>
        <DialogTitle>Record spending</DialogTitle>
        <DialogDescription className="wrap-anywhere">
          {only ? `Money already paid for ${only.name}.` : "Money already paid."}
        </DialogDescription>
      </DialogHeader>
      <div className="my-6 grid gap-4">
        {only ? (
          <input type="hidden" name="itemId" value={only.id} />
        ) : (
          <div className="grid gap-2">
            <Label htmlFor="itemId">Spent on</Label>
            {/* A select forgets its choice after a form action, unless it is made again. */}
            <NativeSelect key={failed?.itemId} id="itemId" name="itemId" defaultValue={failed?.itemId ?? ""} required>
              <option value="" disabled>
                Choose an item
              </option>
              {items.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </NativeSelect>
            {failed?.itemError && <FieldError>{failed.itemError}</FieldError>}
          </div>
        )}
        <FormField
          id="amount"
          label="Amount in shillings (TZS)"
          inputMode="numeric"
          placeholder="500,000"
          defaultValue={failed?.amount}
          error={failed?.amountError}
          autoComplete="off"
          autoFocus={only !== undefined}
          required
        />
        <FormField
          id="note"
          label="What for (optional)"
          placeholder="Deposit"
          defaultValue={failed?.note}
          error={failed?.noteError}
          maxLength={120}
          autoComplete="off"
        />
        {failed?.formError && <FieldError>{failed.formError}</FieldError>}
      </div>
      <DialogFooter>
        <Button type="submit" disabled={pending}>
          {pending ? "Recording…" : "Record spending"}
        </Button>
      </DialogFooter>
    </form>
  )
}
