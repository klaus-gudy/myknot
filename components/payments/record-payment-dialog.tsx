"use client"

import { useActionState, useState } from "react"
import { Plus } from "lucide-react"
import { recordPayment, type Payer, type PaymentFormState } from "@/app/actions/payments"
import { tellMoved } from "@/components/moved-messages"
import { PayerDetails, PersonPicker } from "@/components/payments/person-picker"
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
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { newSubmissionId } from "@/lib/submission-id"

/** The "Record payment" button and its dialog. Without a person, that is chosen first. */
export function RecordPaymentDialog({ slug, person }: { slug: string; person?: Payer }) {
  const [open, setOpen] = useState(false)
  // A fresh form every time the dialog opens.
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
        Record payment
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <RecordPaymentSteps key={formKey} slug={slug} person={person} onSaved={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  )
}

/**
 * What the dialog shows: whom the money came from, then the payment. Put it
 * inside a DialogContent, so that it starts only when the dialog opens, and
 * give it a new key each time.
 */
export function RecordPaymentSteps({
  slug,
  person,
  onSaved,
}: {
  slug: string
  person?: Payer
  onSaved: () => void
}) {
  const [chosen, setChosen] = useState(person)
  // One id for as long as the dialog is open, so it can save only one payment.
  const [submissionId] = useState(newSubmissionId)

  if (!chosen) return <PersonPicker slug={slug} onChoose={setChosen} />
  return (
    <PaymentForm
      person={chosen}
      save={recordPayment.bind(null, slug, chosen.id, submissionId)}
      onSaved={onSaved}
      onChange={person ? undefined : () => setChosen(undefined)}
    />
  )
}

function PaymentForm({
  person,
  save,
  onSaved,
  onChange,
}: {
  person: Payer
  save: (state: PaymentFormState, formData: FormData) => Promise<PaymentFormState>
  onSaved: () => void
  /** Goes back to choosing the person. Left out when there is nothing to choose. */
  onChange?: () => void
}) {
  const [state, action, pending] = useActionState<PaymentFormState, FormData>(
    async (previous, formData) => {
      const next = await save(previous, formData)
      if (next?.status === "saved") {
        tellMoved(person.name, next.movedTo)
        onSaved()
      }
      return next
    },
    undefined
  )
  const failed = state?.status === "error" ? state : undefined

  return (
    <form action={action}>
      <DialogHeader>
        <DialogTitle>Record a payment</DialogTitle>
        <DialogDescription>Money already received from:</DialogDescription>
      </DialogHeader>
      <div className="mt-4 flex items-start justify-between gap-3 rounded-lg border bg-muted/50 px-3 py-2">
        <div className="min-w-0">
          <PayerDetails person={person} />
        </div>
        {onChange && (
          <Button type="button" variant="outline" size="sm" disabled={pending} onClick={onChange}>
            Change
          </Button>
        )}
      </div>
      <FieldGroup className="my-6">
        <Field data-invalid={failed?.amountError ? true : undefined}>
          <FieldLabel htmlFor="payment-amount">Amount in shillings (TZS)</FieldLabel>
          <Input
            id="payment-amount"
            name="amount"
            inputMode="numeric"
            placeholder="50,000"
            defaultValue={failed?.amount}
            aria-invalid={failed?.amountError ? true : undefined}
            autoComplete="off"
            autoFocus
            required
          />
          {failed?.amountError && <FieldError>{failed.amountError}</FieldError>}
        </Field>
        {failed?.formError && <FieldError>{failed.formError}</FieldError>}
      </FieldGroup>
      <DialogFooter>
        <Button type="submit" disabled={pending}>
          {pending ? "Recording…" : "Record payment"}
        </Button>
      </DialogFooter>
    </form>
  )
}
