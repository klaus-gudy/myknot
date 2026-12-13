"use client"

import { useActionState } from "react"
import { createEvent } from "@/app/actions/events"
import { FormField } from "@/components/form-field"
import { Button } from "@/components/ui/button"

export function CreateEventForm() {
  const [state, action, pending] = useActionState(createEvent, undefined)

  return (
    <form action={action} className="grid gap-4">
      <FormField
        id="name"
        label="Event name"
        placeholder="e.g. Neema & Baraka's Wedding"
        defaultValue={state?.name}
        error={state?.error}
        maxLength={80}
        autoFocus
        required
      />
      <Button type="submit" size="lg" className="mt-2 h-10" disabled={pending}>
        {pending ? "Creating…" : "Create event"}
      </Button>
    </form>
  )
}
