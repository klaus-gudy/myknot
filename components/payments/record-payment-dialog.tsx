"use client"

import { useActionState, useState } from "react"
import { Plus } from "lucide-react"
import { recordPayment, type PaymentFormState } from "@/app/actions/payments"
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

type Contributor = { id: string; name: string }

export function RecordPaymentDialog({ slug, contributor }: { slug: string; contributor: Contributor }) {
  const [open, setOpen] = useState(false)
  // Made on each opening: a fresh form, and an id that lets it be saved only once.
  const [form, setForm] = useState({ submissionId: "", today: "" })

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) setForm({ submissionId: crypto.randomUUID(), today: todayInTanzania() })
      }}
    >
      <DialogTrigger render={<Button />}>
        <Plus />
        Record payment
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <PaymentForm
          key={form.submissionId}
          contributorName={contributor.name}
          today={form.today}
          save={recordPayment.bind(null, slug, contributor.id, form.submissionId)}
          onSaved={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  )
}

const methodItems = Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => ({ value, label }))

function PaymentForm({
  contributorName,
  today,
  save,
  onSaved,
}: {
  contributorName: string
  today: string
  save: (state: PaymentFormState, formData: FormData) => Promise<PaymentFormState>
  onSaved: () => void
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
        <DialogDescription>Money already received from {contributorName}.</DialogDescription>
      </DialogHeader>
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
