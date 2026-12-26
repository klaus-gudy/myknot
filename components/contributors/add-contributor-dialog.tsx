"use client"

import { useActionState, useState } from "react"
import { Plus } from "lucide-react"
import { createContributor, type ContributorFormState } from "@/app/actions/contributors"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"

export function AddContributorDialog({ slug }: { slug: string }) {
  const [open, setOpen] = useState(false)
  // A fresh form (and action state) every time the dialog opens.
  const [formKey, setFormKey] = useState(0)

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) setFormKey((k) => k + 1)
      }}
    >
      <DialogTrigger render={<Button />}>
        <Plus />
        Add contributor
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <ContributorForm key={formKey} slug={slug} onSaved={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  )
}

function ContributorForm({ slug, onSaved }: { slug: string; onSaved: () => void }) {
  const [state, action, pending] = useActionState<ContributorFormState, FormData>(
    async (previous, formData) => {
      const next = await createContributor(slug, previous, formData)
      if (next?.status === "saved") onSaved()
      return next
    },
    undefined
  )
  const errors = state?.status === "error" ? state.fieldErrors : {}
  const values = state?.status === "error" ? state.values : undefined

  return (
    <form action={action}>
      <DialogHeader>
        <DialogTitle>Add a contributor</DialogTitle>
        <DialogDescription>They don&apos;t need a myknot account.</DialogDescription>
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
      </FieldGroup>
      <DialogFooter>
        <Button type="submit" disabled={pending}>
          {pending ? "Adding…" : "Add contributor"}
        </Button>
      </DialogFooter>
    </form>
  )
}
