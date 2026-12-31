import type { ComponentProps } from "react"
import { AmountInput } from "@/components/amount-input"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

/** A labelled input with an optional hint and error message. `amount` is for shillings. */
export function FormField({
  id,
  label,
  hint,
  error,
  amount,
  ...inputProps
}: Omit<ComponentProps<typeof Input>, "onChange" | "value"> & {
  id: string
  label: string
  hint?: string
  error?: string
  amount?: boolean
}) {
  const Control = amount ? AmountInput : Input
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Control id={id} name={id} aria-invalid={error ? true : undefined} aria-describedby={describedBy} {...inputProps} />
      {error ? (
        <p id={`${id}-error`} className="text-sm text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  )
}
