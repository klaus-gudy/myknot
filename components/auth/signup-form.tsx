"use client"

import { useActionState, useState } from "react"
import { signup, type AuthFormState } from "@/app/actions/auth"
import { CodeStep } from "@/components/auth/code-step"
import { FormField } from "@/components/form-field"
import { Button } from "@/components/ui/button"

export function SignupForm({ inviteToken }: { inviteToken?: string }) {
  const [changing, setChanging] = useState(false)
  // Kept here, as the server never sends a password back for the second step.
  const [password, setPassword] = useState("")
  const [state, action, pending] = useActionState(async (previous: AuthFormState, formData: FormData) => {
    const next = await signup(previous, formData)
    setChanging(false)
    return next
  }, undefined)
  const asksCode = state?.code !== undefined && !changing

  return (
    <form action={action} className="grid gap-4">
      {inviteToken && <input type="hidden" name="invite" value={inviteToken} />}
      <div className={asksCode ? "hidden" : "grid gap-4"}>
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
          onInput={(event) => setPassword(event.currentTarget.value)}
          defaultValue={password}
          required
        />
      </div>
      {asksCode && (
        <>
          {/* Pressing Enter uses the first button, which would otherwise ask for another code. */}
          <button type="submit" className="hidden" tabIndex={-1} aria-hidden />
          <CodeStep state={state} pending={pending} onBack={() => setChanging(true)} sentence={(to) => `We sent a code to ${to} by SMS.`} />
        </>
      )}
      {state?.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <Button type="submit" size="lg" className="mt-2 h-10" disabled={pending}>
        {pending ? "One moment…" : asksCode || inviteToken ? "Create account" : "Continue"}
      </Button>
    </form>
  )
}
