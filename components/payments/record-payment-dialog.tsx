"use client"

import { useActionState, useState } from "react"
import { Plus } from "lucide-react"
import { recordPayment, type Payer, type PaymentFormState } from "@/app/actions/payments"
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
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { todayInTanzania } from "@/lib/dates"
import { PAYMENT_METHOD_LABELS } from "@/lib/payment-methods"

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
  const [form] = useState(() => ({ submissionId: crypto.randomUUID(), today: todayInTanzania() }))

  if (!chosen) return <PersonPicker slug={slug} onChoose={setChosen} />
  return (
    <PaymentForm
      person={chosen}
      today={form.today}
      save={recordPayment.bind(null, slug, chosen.id, form.submissionId)}
      onSaved={onSaved}
      onChange={person ? undefined : () => setChosen(undefined)}
    />
  )
}

const methodItems = Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => ({ value, label }))

function PaymentForm({
  person,
  today,
  save,
  onSaved,
  onChange,
}: {
  person: Payer
  today: string
  save: (state: PaymentFormState, formData: FormData) => Promise<PaymentFormState>
  onSaved: () => void
  /** Goes back to choosing the person. Left out when there is nothing to choose. */
  onChange?: () => void
}) {
  const [state, action, pending] = useActionState<PaymentFormState, FormData>(
    async (previous, formData) => {
      const next = await save(previous, formData)
      if (next?.status === "saved") onSaved()
      return next
    },
    undefined
  )
  // Held here because a Select, unlike an input, can't be given a new default after an error.
  const [method, setMethod] = useState<string | null>(null)
  const failed = state?.status === "error" ? state : undefined
  const errors = failed?.fieldErrors ?? {}
  const values = failed?.values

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
        <Field data-invalid={errors.amount ? true : undefined}>
          <FieldLabel htmlFor="payment-amount">Amount in shillings (TZS)</FieldLabel>
          <Input
            id="payment-amount"
            name="amount"
            inputMode="numeric"
            placeholder="50,000"
            defaultValue={values?.amount}
            aria-invalid={errors.amount ? true : undefined}
            autoComplete="off"
            autoFocus
            required
          />
          {errors.amount && <FieldError>{errors.amount}</FieldError>}
        </Field>
        <Field data-invalid={errors.receivedOn ? true : undefined}>
          <FieldLabel htmlFor="payment-day">Date received</FieldLabel>
          <Input
            id="payment-day"
            name="receivedOn"
            type="date"
            max={today}
            defaultValue={values?.receivedOn ?? today}
            aria-invalid={errors.receivedOn ? true : undefined}
            required
          />
          {errors.receivedOn && <FieldError>{errors.receivedOn}</FieldError>}
        </Field>
        <Field data-invalid={errors.method ? true : undefined}>
          <FieldLabel htmlFor="payment-method">Method</FieldLabel>
          <Select name="method" items={methodItems} value={method} onValueChange={setMethod}>
            <SelectTrigger
              id="payment-method"
              className="w-full"
              aria-invalid={errors.method ? true : undefined}
            >
              <SelectValue placeholder="How did it arrive?" />
            </SelectTrigger>
            <SelectContent>
              {methodItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {errors.method && <FieldError>{errors.method}</FieldError>}
        </Field>
        <Field data-invalid={errors.reference ? true : undefined}>
          <FieldLabel htmlFor="payment-reference">Reference (optional)</FieldLabel>
          <Input
            id="payment-reference"
            name="reference"
            defaultValue={values?.reference}
            aria-invalid={errors.reference ? true : undefined}
            autoComplete="off"
          />
          <FieldDescription>For example the M-Pesa code or bank slip number.</FieldDescription>
          {errors.reference && <FieldError>{errors.reference}</FieldError>}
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
