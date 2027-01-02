"use client"

import { useActionState, useState } from "react"
import { choosePassword, type AuthFormState } from "@/app/actions/auth"
import { CodeStep } from "@/components/auth/code-step"
import { FormField } from "@/components/form-field"
import { Button } from "@/components/ui/button"

/** Replaces a forgotten password: first the number, then its code and a new password. */
export function PasswordForm({ inviteToken }: { inviteToken?: string }) {
  const [changing, setChanging] = useState(false)
  const [state, action, pending] = useActionState(async (previous: AuthFormState, formData: FormData) => {
    const next = await choosePassword(previous, formData)
    setChanging(false)
    return next
  }, undefined)
  const asksCode = state?.code !== undefined && !changing

  return (
    <form action={action} className="grid gap-4">
      {inviteToken && <input type="hidden" name="invite" value={inviteToken} />}
      <div className={asksCode ? "hidden" : undefined}>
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
      </div>
      {asksCode && (
        <>
          {/* Pressing Enter uses the first button, which would otherwise ask for another code. */}
          <button type="submit" className="hidden" tabIndex={-1} aria-hidden />
          <CodeStep
            state={state}
            pending={pending}
            onBack={() => setChanging(true)}
            sentence={(to) => `If ${to} has an account, we sent it a code by SMS.`}
          />
          <FormField
            id="password"
            label="New password"
            type="password"
            autoComplete="new-password"
            hint="At least 8 characters. Other phones and computers are logged out."
            error={state.fieldErrors?.password}
          />
        </>
      )}
      {state?.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <Button type="submit" size="lg" className="mt-2 h-10" disabled={pending}>
        {pending ? "One moment…" : asksCode ? "Save password" : "Send a code"}
      </Button>
    </form>
  )
}
