"use client"

import { useActionState, useState, useTransition } from "react"
import { Pencil, Plus, Trash2 } from "lucide-react"
import { createRole, deleteRole, renameRole, type RoleNameState } from "@/app/actions/roles"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"

/** Adds a role, then opens its page to choose what it allows. */
export function CreateRoleDialog({ slug }: { slug: string }) {
  return (
    <NameDialog
      trigger={<Button />}
      icon={<Plus />}
      button="New role"
      title="New role"
      description="It starts with no permissions. You choose them next."
      submitText="Create role"
      pendingText="Creating…"
      save={createRole.bind(null, slug)}
    />
  )
}

export function RenameRoleDialog({ slug, role }: { slug: string; role: { id: string; name: string } }) {
  return (
    <NameDialog
      trigger={<Button variant="outline" size="sm" />}
      icon={<Pencil />}
      button="Rename"
      title={`Rename ${role.name}`}
      description="Everyone with this role keeps it, under the new name."
      submitText="Save"
      pendingText="Saving…"
      name={role.name}
      save={renameRole.bind(null, slug, role.id)}
    />
  )
}

type NameFormProps = {
  title: string
  description: string
  submitText: string
  pendingText: string
  name?: string
  save: (state: RoleNameState, formData: FormData) => Promise<RoleNameState>
}

function NameDialog({
  trigger,
  icon,
  button,
  ...form
}: NameFormProps & { trigger: React.ReactElement; icon: React.ReactNode; button: string }) {
  const [open, setOpen] = useState(false)
  // A fresh form (and action state) every time the dialog opens.
  const [formKey, setFormKey] = useState(0)
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) setFormKey((k) => k + 1)
      }}
    >
      <DialogTrigger render={trigger}>
        {icon}
        {button}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <NameForm key={formKey} {...form} onSaved={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  )
}

function NameForm({ title, description, submitText, pendingText, name, save, onSaved }: NameFormProps & { onSaved: () => void }) {
  const [state, action, pending] = useActionState<RoleNameState, FormData>(async (previous, formData) => {
    const next = await save(previous, formData)
    if (next?.status === "saved") onSaved()
    return next
  }, undefined)
  const failed = state?.status === "error" ? state : undefined

  return (
    <form action={action}>
      <DialogHeader>
        <DialogTitle className="wrap-anywhere">{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      <Field className="my-6" data-invalid={failed ? true : undefined}>
        <FieldLabel htmlFor="role-name">Name</FieldLabel>
        <Input
          id="role-name"
          name="name"
          placeholder="Cashier"
          defaultValue={failed?.name ?? name}
          aria-invalid={failed ? true : undefined}
          autoComplete="off"
          autoFocus
          required
        />
        {failed && <FieldError>{failed.error}</FieldError>}
      </Field>
      <DialogFooter>
        <Button type="submit" disabled={pending}>
          {pending ? pendingText : submitText}
        </Button>
      </DialogFooter>
    </form>
  )
}

/** Deletes a role after confirming, or says why it can't be deleted. */
export function DeleteRoleDialog({
  slug,
  role,
  invites,
  invitesWillGive,
  refused,
}: {
  slug: string
  role: { id: string; name: string }
  /** How many open invites give this role, and the role they would give instead. */
  invites: number
  invitesWillGive: string
  refused?: string
}) {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string>()
  const [pending, startTransition] = useTransition()
  const why = refused ?? error

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) setError(undefined)
      }}
    >
      <DialogTrigger render={<Button variant="outline" size="sm" />}>
        <Trash2 />
        Delete
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="wrap-anywhere">
            {why ? `${role.name} can't be deleted` : `Delete ${role.name}?`}
          </DialogTitle>
          <DialogDescription>
            {why ??
              `${
                invites > 0
                  ? `${invites === 1 ? "1 invite is" : `${invites} invites are`} waiting with this role, and will give ${invitesWillGive} instead. `
                  : ""
              }This can't be undone.`}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={() => setOpen(false)}>
            {why ? "Close" : "Cancel"}
          </Button>
          {!why && (
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const result = await deleteRole(slug, role.id)
                  setError(result?.error)
                })
              }
            >
              {pending ? "Deleting…" : "Delete role"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
