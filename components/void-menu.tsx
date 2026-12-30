"use client"

import { useActionState, useState } from "react"
import { Ban, MoreHorizontal } from "lucide-react"
import type { VoidFormState } from "@/app/actions/payments"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"

type Save = (state: VoidFormState, formData: FormData) => Promise<VoidFormState>

type Props = {
  /** What the menu is for, to people who can't see the row it is in. */
  label: string
  /** "payment" or "spending". */
  what: string
  /** Tells people which one they are voiding. */
  description: string
  /** Who will read the reason. */
  readers: string
  voided: boolean
  save: Save
}

/**
 * A red three-dot button, its menu, and the dialog that voids money recorded by
 * mistake. Render it for voided ones too: it shows no button, but if someone
 * else voided it first, the dialog stays open to say so when the list refreshes
 * behind it.
 */
export function VoidMenu({ voided, label, what, ...form }: Props) {
  const [open, setOpen] = useState(false)
  // A fresh form (and action state) every time the dialog opens.
  const [formKey, setFormKey] = useState(0)

  return (
    <>
      {!voided && (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="destructive"
                size="icon-sm"
                aria-label={label}
              />
            }
          >
            <MoreHorizontal />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-auto">
            <DropdownMenuItem
              variant="destructive"
              onClick={() => {
                setFormKey((k) => k + 1)
                setOpen(true)
              }}
            >
              <Ban />
              Void {what}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <VoidForm key={formKey} what={what} {...form} onSaved={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  )
}

function VoidForm({
  what,
  description,
  readers,
  save,
  onSaved,
}: Omit<Props, "label" | "voided"> & { onSaved: () => void }) {
  const [state, action, pending] = useActionState<VoidFormState, FormData>(async (previous, formData) => {
    const next = await save(previous, formData)
    if (next?.status === "saved") onSaved()
    return next
  }, undefined)
  const failed = state?.status === "error" ? state : undefined

  return (
    <form action={action}>
      <DialogHeader>
        <DialogTitle>Void this {what}?</DialogTitle>
        <DialogDescription className="wrap-anywhere">
          {description} It stays in the list, crossed out, and stops counting. This can&apos;t be undone.
        </DialogDescription>
      </DialogHeader>
      <FieldGroup className="my-6">
        <Field data-invalid={failed?.reasonError ? true : undefined}>
          <FieldLabel htmlFor="void-reason">Reason</FieldLabel>
          <Input
            id="void-reason"
            name="reason"
            placeholder="Wrong amount"
            defaultValue={failed?.reason}
            aria-invalid={failed?.reasonError ? true : undefined}
            autoComplete="off"
            autoFocus
            required
          />
          <FieldDescription>Everyone who can see {readers} will see this.</FieldDescription>
          {failed?.reasonError && <FieldError>{failed.reasonError}</FieldError>}
        </Field>
        {failed?.formError && <FieldError>{failed.formError}</FieldError>}
      </FieldGroup>
      <DialogFooter>
        <Button type="submit" variant="destructive" disabled={pending}>
          {pending ? "Voiding…" : `Void ${what}`}
        </Button>
      </DialogFooter>
    </form>
  )
}
