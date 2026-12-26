"use client"

import { useActionState } from "react"
import type { ContributorFormState } from "@/app/actions/contributors"
import { Button } from "@/components/ui/button"
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"

type SaveAction = (state: ContributorFormState, formData: FormData) => Promise<ContributorFormState>

/** The add and edit form, shown inside a dialog. */
export function ContributorForm({
  title,
  description,
  submitText,
  pendingText,
  save,
  initial,
  onSaved,
}: {
  title: string
  description: string
  submitText: string
  pendingText: string
  save: SaveAction
  initial?: { name: string; phone: string; pledge: string }
  onSaved: () => void
}) {
  const [state, action, pending] = useActionState<ContributorFormState, FormData>(
    async (previous, formData) => {
      const next = await save(previous, formData)
      if (next?.status === "saved") onSaved()
      return next
    },
    undefined
  )
  const errors = state?.status === "error" ? state.fieldErrors : {}
  const values = state?.status === "error" ? state.values : initial
  const formError = state?.status === "error" ? state.formError : undefined

  return (
    <form action={action}>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      <FieldGroup className="my-6">
        <Field data-invalid={errors.name ? true : undefined}>
          <FieldLabel htmlFor="contributor-name">Name</FieldLabel>
          <Input
            id="contributor-name"
            name="name"
            defaultValue={values?.name}
            aria-invalid={errors.name ? true : undefined}
            autoFocus
            required
          />
          {errors.name && <FieldError>{errors.name}</FieldError>}
        </Field>
        <Field data-invalid={errors.phone ? true : undefined}>
          <FieldLabel htmlFor="contributor-phone">Phone number (optional)</FieldLabel>
          <Input
            id="contributor-phone"
            name="phone"
            type="tel"
            placeholder="0712 345 678"
            defaultValue={values?.phone}
            aria-invalid={errors.phone ? true : undefined}
          />
          {errors.phone && <FieldError>{errors.phone}</FieldError>}
        </Field>
        <Field data-invalid={errors.pledge ? true : undefined}>
          <FieldLabel htmlFor="contributor-pledge">Pledge in shillings (TZS)</FieldLabel>
          <Input
            id="contributor-pledge"
            name="pledge"
            inputMode="numeric"
            placeholder="50,000"
            defaultValue={values?.pledge}
            aria-invalid={errors.pledge ? true : undefined}
          />
          <FieldDescription>Leave empty if they haven&apos;t promised an amount yet.</FieldDescription>
          {errors.pledge && <FieldError>{errors.pledge}</FieldError>}
        </Field>
        {formError && <FieldError>{formError}</FieldError>}
      </FieldGroup>
      <DialogFooter>
        <Button type="submit" disabled={pending}>
          {pending ? pendingText : submitText}
        </Button>
      </DialogFooter>
    </form>
  )
}
