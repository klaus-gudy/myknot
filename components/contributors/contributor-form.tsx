"use client"

import { useActionState, useState } from "react"
import type { ContributorFormState } from "@/app/actions/contributors"
import { tellMoved } from "@/components/moved-messages"
import { AmountInput } from "@/components/amount-input"
import { Button } from "@/components/ui/button"
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect } from "@/components/native-select"
import type { ContributorValues } from "@/lib/contributor-input"

type SaveAction = (state: ContributorFormState, formData: FormData) => Promise<ContributorFormState>

export type GroupChoice = { id: string; name: string }

/**
 * What the form asks for: someone who pledged, a guest (whose phone connects them
 * to their pledge later), everything about someone, or only their pledge.
 */
type Fields = "pledged" | "guest" | "all" | "pledge"

/** The add and edit form, shown inside a dialog. */
export function ContributorForm({
  title,
  description,
  submitText,
  pendingText,
  save,
  fields,
  groups = [],
  initial,
  pledgeNote,
  onSaved,
}: {
  title: string
  description: string
  submitText: string
  pendingText: string
  save: SaveAction
  fields: Fields
  /** The event's groups, to choose one from. */
  groups?: GroupChoice[]
  initial?: { name: string; phone: string; email: string; pledge: string; groupId?: string | null; language?: "SW" | "EN" | null }
  /** Shown under the pledge. */
  pledgeNote?: string
  onSaved: () => void
}) {
  const [state, action, pending] = useActionState<ContributorFormState, FormData>(
    async (previous, formData) => {
      const next = await save(previous, formData)
      if (next?.status === "saved") {
        tellMoved(String(formData.get("name")), next.movedTo)
        onSaved()
      }
      return next
    },
    undefined
  )
  const errors = state?.status === "error" ? state.fieldErrors : {}
  // Why, once a pledge that was there becomes another.
  const [newPledge, setNewPledge] = useState(false)
  const values: (ContributorValues & { reason?: string }) | undefined = state?.status === "error" ? state.values : initial
  const formError = state?.status === "error" ? state.formError : undefined
  const onlyPledge = fields === "pledge"
  const needsPhone = fields === "guest"
  const needsPledge = fields === "pledged" || onlyPledge

  return (
    <form
      action={action}
      onChange={(event) => {
        const pledge = String(new FormData(event.currentTarget).get("pledge") ?? "").trim()
        setNewPledge(!!initial?.pledge && pledge !== initial.pledge)
      }}
    >
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      <FieldGroup className="my-6">
        {onlyPledge ? (
          <>
            <input type="hidden" name="name" value={initial?.name} />
            <input type="hidden" name="phone" value={initial?.phone} />
          </>
        ) : (
          <>
            <Field data-invalid={errors.name ? true : undefined}>
              <FieldLabel htmlFor="contributor-name">Name</FieldLabel>
              <Input
                id="contributor-name"
                name="name"
                defaultValue={values?.name}
                aria-invalid={errors.name ? true : undefined}
                autoFocus
                required
              />
              {errors.name && <FieldError>{errors.name}</FieldError>}
            </Field>
            <Field data-invalid={errors.phone ? true : undefined}>
              <FieldLabel htmlFor="contributor-phone">{needsPhone ? "Phone number" : "Phone number (optional)"}</FieldLabel>
              <Input
                id="contributor-phone"
                name="phone"
                type="tel"
                placeholder="0712 345 678"
                defaultValue={values?.phone}
                aria-invalid={errors.phone ? true : undefined}
                required={needsPhone}
              />
              {needsPhone && <FieldDescription>When they pledge with this number, they move to Contributors.</FieldDescription>}
              {errors.phone && <FieldError>{errors.phone}</FieldError>}
            </Field>
            <Field data-invalid={errors.email ? true : undefined}>
              <FieldLabel htmlFor="contributor-email">Email (optional)</FieldLabel>
              <Input
                id="contributor-email"
                name="email"
                // Not type="email": the browser would stop the form before it says what is wrong.
                inputMode="email"
                autoCapitalize="none"
                autoComplete="off"
                placeholder="jina@example.com"
                defaultValue={values?.email}
                aria-invalid={errors.email ? true : undefined}
              />
              {errors.email && <FieldError>{errors.email}</FieldError>}
            </Field>
          </>
        )}
        {fields !== "guest" && (
          <Field data-invalid={errors.pledge ? true : undefined}>
            <FieldLabel htmlFor="contributor-pledge">Pledge in shillings (TZS)</FieldLabel>
            <AmountInput
              id="contributor-pledge"
              name="pledge"
              placeholder="50,000"
              defaultValue={values?.pledge}
              aria-invalid={errors.pledge ? true : undefined}
              autoFocus={onlyPledge}
              required={needsPledge}
            />
            {pledgeNote && <FieldDescription>{pledgeNote}</FieldDescription>}
            {errors.pledge && <FieldError>{errors.pledge}</FieldError>}
          </Field>
        )}
        {(newPledge || errors.reason) && (
          <Field data-invalid={errors.reason ? true : undefined}>
            <FieldLabel htmlFor="contributor-reason">Why does the pledge change?</FieldLabel>
            <Input
              id="contributor-reason"
              name="reason"
              placeholder="They called to add more"
              defaultValue={values?.reason}
              aria-invalid={errors.reason ? true : undefined}
              autoComplete="off"
              required
            />
            {errors.reason && <FieldError>{errors.reason}</FieldError>}
          </Field>
        )}
        {!onlyPledge && groups.length > 0 && (
          <Field>
            <FieldLabel htmlFor="contributor-group">Group</FieldLabel>
            <NativeSelect id="contributor-group" name="group" defaultValue={initial?.groupId ?? ""}>
              <option value="">No group</option>
              {groups.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </NativeSelect>
          </Field>
        )}
        {fields === "all" && (
          <Field>
            <FieldLabel htmlFor="contributor-language">Write to them in</FieldLabel>
            <NativeSelect id="contributor-language" name="language" defaultValue={initial?.language ?? ""}>
              <option value="">The event&apos;s language</option>
              <option value="SW">Kiswahili</option>
              <option value="EN">English</option>
            </NativeSelect>
          </Field>
        )}
        {onlyPledge && (errors.name || errors.phone) && <FieldError>{errors.name ?? errors.phone}</FieldError>}
        {formError && <FieldError>{formError}</FieldError>}
      </FieldGroup>
      <DialogFooter>
        <Button type="submit" disabled={pending}>
          {pending ? pendingText : submitText}
        </Button>
      </DialogFooter>
    </form>
  )
}
