"use client"

import { useActionState } from "react"
import { CircleCheck } from "lucide-react"
import { submitPledge, type PledgeFormState } from "@/app/actions/pledges"
import { FormField } from "@/components/form-field"
import { Button } from "@/components/ui/button"

/** The public form behind a pledge link. */
export function PledgeForm({ code, collector }: { code: string; collector: string }) {
  const [state, action, pending] = useActionState<PledgeFormState, FormData>(
    submitPledge.bind(null, code),
    undefined
  )

  if (state?.status === "sent") {
    return (
      <div role="status" className="flex gap-3">
        <CircleCheck className="mt-0.5 size-5 shrink-0 text-primary" />
        <div className="grid gap-1">
          <p className="font-medium">Thank you!</p>
          <p className="text-sm text-muted-foreground">
            Your pledge was sent. {collector === "the committee" ? "The committee" : collector} will confirm it and
            tell you how to pay.
          </p>
        </div>
      </div>
    )
  }

  const errors = state?.fieldErrors ?? {}
  return (
    <form action={action} className="grid gap-5">
      <FormField
        id="name"
        label="Your name"
        defaultValue={state?.values.name}
        error={errors.name}
        autoComplete="name"
        className="h-10"
        required
      />
      <FormField
        id="phone"
        label="Phone number"
        type="tel"
        placeholder="0712 345 678"
        defaultValue={state?.values.phone}
        error={errors.phone}
        autoComplete="tel"
        className="h-10"
        required
      />
      <FormField
        id="amount"
        label="Amount in shillings (TZS)"
        inputMode="numeric"
        placeholder="50,000"
        defaultValue={state?.values.amount}
        error={errors.amount}
        autoComplete="off"
        className="h-10"
        required
      />
      {/* A trap for simple bots, out of sight and reach for people. */}
      <div aria-hidden className="absolute -left-[9999px]">
        <label htmlFor="extra">Leave this empty</label>
        <input id="extra" name="extra" tabIndex={-1} autoComplete="off" />
      </div>
      {state?.formError && (
        <p role="alert" className="text-sm text-destructive">
          {state.formError}
        </p>
      )}
      <Button type="submit" className="h-10" disabled={pending}>
        {pending ? "Sending…" : "Send my pledge"}
      </Button>
    </form>
  )
}
