"use client"

import { useActionState, useState } from "react"
import { saveDetails, type DetailsState } from "@/app/actions/details"
import { FormField } from "@/components/form-field"
import { PageHeading } from "@/components/event/page-heading"
import { NativeSelect } from "@/components/native-select"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { FieldError } from "@/components/ui/field"
import { Label } from "@/components/ui/label"
import { DETAIL_LIMITS, type DetailValues } from "@/lib/messages/details"

/** Whether anything in the form differs from what is saved. */
function differs(form: HTMLFormElement, saved: DetailValues) {
  const typed = new FormData(form)
  return Object.entries(saved).some(([name, value]) =>
    name === "cancelled" ? typed.has(name) !== (value !== "") : String(typed.get(name) ?? "").trim() !== value
  )
}

/** The page's title with Save beside it, and what messages can tell about the wedding. */
export function DetailsForm({ slug, initial }: { slug: string; initial: DetailValues }) {
  const [saved, setSaved] = useState(initial)
  const [changed, setChanged] = useState(false)
  const [state, action, pending] = useActionState<DetailsState, FormData>(async (previous, formData) => {
    const next = await saveDetails(slug, previous, formData)
    if (next?.status === "saved") {
      setSaved(next.values)
      setChanged(false)
    }
    return next
  }, undefined)
  const values = state?.values ?? initial
  const errors = state?.status === "error" ? state.errors : {}
  const field = (name: keyof DetailValues) => ({
    id: name,
    defaultValue: values[name],
    error: errors[name],
    maxLength: name in DETAIL_LIMITS ? DETAIL_LIMITS[name as keyof typeof DETAIL_LIMITS] : undefined,
  })

  return (
    <form action={action} onChange={(event) => setChanged(differs(event.currentTarget, saved))} className="grid gap-6">
      {/* Stays in view, as the form is longer than the screen. */}
      <div className="sticky top-0 z-10 -mx-4 -my-3 flex items-center justify-between gap-4 bg-background px-4 py-3 md:-mx-6 md:px-6">
        <PageHeading title="Wedding details" description="Used in messages. Leave empty what isn't known yet." />
        <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row-reverse sm:items-center sm:gap-4">
          <Button type="submit" disabled={pending || !changed}>
            {pending ? "Saving…" : "Save"}
          </Button>
          {!pending && !changed && state?.status === "saved" && (
            <p role="status" className="text-sm text-muted-foreground">
              Saved
            </p>
          )}
        </div>
      </div>
      {!pending && state?.status === "error" && <FieldError>Not saved. Something below needs another look.</FieldError>}
      <Card>
        <CardHeader>
          <CardTitle>The wedding</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <FormField label="Bride" {...field("brideName")} />
          <FormField label="Groom" {...field("groomName")} />
          <FormField label="Date" type="date" {...field("weddingDate")} />
          <FormField label="Time" placeholder="14:00" {...field("weddingTime")} />
          <FormField label="Place" {...field("venue")} />
          <FormField label="Committee name" {...field("committeeName")} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Contributions</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <FormField label="Last day to contribute" type="date" {...field("contributionDeadline")} />
          <FormField label="Goal in shillings (TZS)" amount placeholder="20,000,000" {...field("target")} />
          <FormField label="Payment number" placeholder="0712 345 678 or till number" {...field("paymentPhone")} />
          <FormField label="Bank account" {...field("bankDetails")} />
          <div className="sm:col-span-2">
            <FormField label="How to pay" hint="A short sentence, as it goes into an SMS." {...field("paymentInstructions")} />
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Messages</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="grid gap-2 sm:max-w-xs">
            <Label htmlFor="language">Language</Label>
            {/* A select forgets its choice after a form action, unless it is made again. */}
            <NativeSelect key={values.language} id="language" name="language" defaultValue={values.language}>
              <option value="SW">Kiswahili</option>
              <option value="EN">English</option>
            </NativeSelect>
            <p className="text-xs text-muted-foreground">For people whose own language isn&apos;t set.</p>
          </div>
          <Label className="items-start gap-2 font-normal">
            <Checkbox key={values.cancelled} name="cancelled" defaultChecked={values.cancelled !== ""} />
            The wedding is cancelled. No message goes out by itself.
          </Label>
        </CardContent>
      </Card>
    </form>
  )
}
