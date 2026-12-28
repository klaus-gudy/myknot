"use client"

import { useActionState, useState } from "react"
import { Ban, MoreHorizontal } from "lucide-react"
import { voidPayment, type VoidFormState } from "@/app/actions/payments"
import { tellMoved } from "@/components/moved-messages"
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

/** `from`, `amount` and `time` are ready to show, so people can see which payment they are voiding. */
type Payment = { id: string; from: string; amount: string; time: string; voided: boolean }

/**
 * A red three-dot button, its menu, and the dialog that voids. Render it for
 * voided payments too: it shows no button, but if someone else voided the
 * payment first, the dialog stays open to say so when the list refreshes
 * behind it.
 */
export function VoidPaymentMenu({ slug, payment }: { slug: string; payment: Payment }) {
  const [open, setOpen] = useState(false)
  // A fresh form (and action state) every time the dialog opens.
  const [formKey, setFormKey] = useState(0)

  return (
    <>
      {!payment.voided && (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="destructive"
                size="icon-sm"
                aria-label={`Actions for ${payment.amount} from ${payment.from}, ${payment.time}`}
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
              Void payment
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <VoidForm
            key={formKey}
            payment={payment}
            save={voidPayment.bind(null, slug, payment.id)}
            onSaved={() => setOpen(false)}
          />
        </DialogContent>
      </Dialog>
    </>
  )
}

function VoidForm({
  payment,
  save,
  onSaved,
}: {
  payment: Payment
  save: (state: VoidFormState, formData: FormData) => Promise<VoidFormState>
  onSaved: () => void
}) {
  const [state, action, pending] = useActionState<VoidFormState, FormData>(async (previous, formData) => {
    const next = await save(previous, formData)
    if (next?.status === "saved") {
      tellMoved(payment.from, next.movedTo)
      onSaved()
    }
    return next
  }, undefined)
  const failed = state?.status === "error" ? state : undefined

  return (
    <form action={action}>
      <DialogHeader>
        <DialogTitle>Void this payment?</DialogTitle>
        <DialogDescription className="wrap-anywhere">
          {payment.amount} from {payment.from}, recorded {payment.time}. It stays in the list, crossed out, and stops counting.
          This can&apos;t be undone.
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
          <FieldDescription>Everyone who can see contributions will see this.</FieldDescription>
          {failed?.reasonError && <FieldError>{failed.reasonError}</FieldError>}
        </Field>
        {failed?.formError && <FieldError>{failed.formError}</FieldError>}
      </FieldGroup>
      <DialogFooter>
        <Button type="submit" variant="destructive" disabled={pending}>
          {pending ? "Voiding…" : "Void payment"}
        </Button>
      </DialogFooter>
    </form>
  )
}
