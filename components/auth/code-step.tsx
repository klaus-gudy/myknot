"use client"

import type { AuthFormState } from "@/app/actions/auth"
import { FormField } from "@/components/form-field"
import { Button } from "@/components/ui/button"

/** The second step of a form that sends a code: where it was sent, the field for it, and how to get another. */
export function CodeStep({
  state,
  pending,
  onBack,
  sentence,
}: {
  state: NonNullable<AuthFormState>
  pending: boolean
  onBack: () => void
  /** Where the code went, given the number. */
  sentence: (to: string) => string
}) {
  if (!state.code) return null
  return (
    <div className="grid gap-4">
      {state.code.shown ? (
        <p role="status" className="rounded-lg bg-muted p-3 text-sm">
          No SMS was sent to {state.code.to}, as myknot is still being developed. The code is{" "}
          <strong className="font-semibold tabular-nums">{state.code.shown}</strong>.
        </p>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          {sentence(state.code.to)} It works for 10 minutes.
        </p>
      )}
      <FormField
        id="code"
        label="Code"
        inputMode="numeric"
        autoComplete="one-time-code"
        placeholder="123456"
        maxLength={10}
        error={state.fieldErrors?.code}
        autoFocus
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="again" value="1" variant="outline" size="sm" disabled={pending}>
          Send another code
        </Button>
        <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={onBack}>
          Change the number
        </Button>
      </div>
    </div>
  )
}
