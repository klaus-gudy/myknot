"use client"

import { useActionState } from "react"
import { signup } from "@/app/actions/auth"
import { FormField } from "@/components/form-field"
import { Button } from "@/components/ui/button"

export function SignupForm({ inviteToken }: { inviteToken?: string }) {
  const [state, action, pending] = useActionState(signup, undefined)

  return (
    <form action={action} className="grid gap-4">
      {inviteToken && <input type="hidden" name="invite" value={inviteToken} />}
      <FormField
        id="name"
        label="Your name"
        autoComplete="name"
        defaultValue={state?.values?.name}
        error={state?.fieldErrors?.name}
        required
      />
      <FormField
        id="phone"
        label="Phone number"
        type="tel"
        autoComplete="tel"
        placeholder="0712 345 678"
        defaultValue={state?.values?.phone}
        error={state?.fieldErrors?.phone}
        required
      />
      <FormField
        id="password"
        label="Password"
        type="password"
        autoComplete="new-password"
        hint="At least 8 characters."
        error={state?.fieldErrors?.password}
        required
      />
      {state?.error && <p className="text-sm text-destructive">{state.error}</p>}
      <Button type="submit" size="lg" className="mt-2 h-10" disabled={pending}>
        {pending ? "Creating account…" : "Create account"}
      </Button>
    </form>
  )
}
