"use client"

import Link from "next/link"
import { useActionState } from "react"
import { login } from "@/app/actions/auth"
import { FormField } from "@/components/form-field"
import { Button } from "@/components/ui/button"

export function LoginForm({ inviteToken }: { inviteToken?: string }) {
  const [state, action, pending] = useActionState(login, undefined)

  return (
    <form action={action} className="grid gap-4">
      {inviteToken && <input type="hidden" name="invite" value={inviteToken} />}
      <FormField
        id="phone"
        label="Phone number"
        type="tel"
        autoComplete="tel"
        placeholder="0712 345 678"
        defaultValue={state?.values?.phone}
        required
      />
      <FormField
        id="password"
        label="Password"
        type="password"
        autoComplete="current-password"
        required
      />
      <Link
        href={inviteToken ? `/forgot?invite=${inviteToken}` : "/forgot"}
        className="w-fit text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
      >
        Forgot your password?
      </Link>
      {state?.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <Button type="submit" size="lg" className="mt-2 h-10" disabled={pending}>
        {pending ? "Logging in…" : "Log in"}
      </Button>
    </form>
  )
}
