"use client"

import { useActionState } from "react"
import type { ItemFormState } from "@/app/actions/budget"
import { FormField } from "@/components/form-field"
import { Button } from "@/components/ui/button"
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { FieldError } from "@/components/ui/field"

/** Adds or changes a budget item. Put it inside a DialogContent. */
export function ItemForm({
  title,
  submitText,
  initial,
  save,
  onSaved,
}: {
  title: string
  submitText: string
  /** `planned` as it is typed. */
  initial?: { name: string; planned: string }
  save: (state: ItemFormState, formData: FormData) => Promise<ItemFormState>
  onSaved: () => void
}) {
  const [state, action, pending] = useActionState<ItemFormState, FormData>(async (previous, formData) => {
    const next = await save(previous, formData)
    if (next?.status === "saved") onSaved()
    return next
  }, undefined)
  const failed = state?.status === "error" ? state : undefined
  const values = failed ?? initial

  return (
    <form action={action}>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>Something the event has to pay for.</DialogDescription>
      </DialogHeader>
      <div className="my-6 grid gap-4">
        <FormField
          id="name"
          label="Name"
          placeholder="Hall"
          defaultValue={values?.name}
          error={failed?.nameError}
          maxLength={80}
          autoComplete="off"
          autoFocus
          required
        />
        <FormField
          id="planned"
          label="Planned amount in shillings (TZS)"
          inputMode="numeric"
          placeholder="3,000,000"
          defaultValue={values?.planned}
          error={failed?.plannedError}
          autoComplete="off"
          required
        />
        {failed?.formError && <FieldError>{failed.formError}</FieldError>}
      </div>
      <DialogFooter>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : submitText}
        </Button>
      </DialogFooter>
    </form>
  )
}
