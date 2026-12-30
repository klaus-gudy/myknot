"use client"

import { useActionState } from "react"
import { saveDetails, type DetailsState } from "@/app/actions/details"
import { FormField } from "@/components/form-field"
import { NativeSelect } from "@/components/native-select"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { FieldError } from "@/components/ui/field"
import { Label } from "@/components/ui/label"
import { DETAIL_LIMITS, type DetailValues } from "@/lib/messages/details"

/** What messages can tell about the wedding. */
export function DetailsForm({ slug, initial }: { slug: string; initial: DetailValues }) {
  const [state, action, pending] = useActionState<DetailsState, FormData>(saveDetails.bind(null, slug), undefined)
  const values = state?.values ?? initial
  const errors = state?.status === "error" ? state.errors : {}
  const field = (name: keyof DetailValues) => ({
    id: name,
    defaultValue: values[name],
    error: errors[name],
    maxLength: name in DETAIL_LIMITS ? DETAIL_LIMITS[name as keyof typeof DETAIL_LIMITS] : undefined,
  })

  return (
    <form action={action} className="grid gap-6">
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
          <FormField label="Goal in shillings (TZS)" inputMode="numeric" placeholder="20,000,000" {...field("target")} />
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
      <div className="flex items-center gap-4">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
        {!pending && state?.status === "saved" && (
          <p role="status" className="text-sm text-muted-foreground">
            Saved
          </p>
        )}
        {!pending && state?.status === "error" && <FieldError>Something needs another look above.</FieldError>}
      </div>
    </form>
  )
}
