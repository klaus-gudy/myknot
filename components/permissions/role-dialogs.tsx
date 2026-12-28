"use client"

import { useActionState, useState, useTransition } from "react"
import { MoreHorizontal, Pencil, Plus, ShieldCheck, Trash2 } from "lucide-react"
import { createRole, deleteRole, renameRole, type RoleNameState } from "@/app/actions/roles"
import { EventLink } from "@/components/event/page-area"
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"

/** Adds a role, then opens its page to choose what it allows. */
export function CreateRoleDialog({ slug }: { slug: string }) {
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
      <DialogTrigger render={<Button />}>
        <Plus />
        New role
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <NameForm
          key={formKey}
          title="New role"
          description="It starts with no permissions. You choose them next."
          submitText="Create role"
          pendingText="Creating…"
          save={createRole.bind(null, slug)}
          onSaved={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  )
}

type Role = { id: string; name: string }
/** What deleting the role would do, from `checkDelete`. */
type Deletion = { invites: number; invitesWillGive: string; refused?: string }

/** The menu at the end of a role's row. Without `deletion`, for those who may only look, it only opens the role. */
export function RoleActions({ slug, role, deletion }: { slug: string; role: Role; deletion?: Deletion | null }) {
  const [renaming, setRenaming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  // A fresh form or message every time a dialog opens.
  const [formKey, setFormKey] = useState(0)

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${role.name}`} />}>
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto">
          <DropdownMenuItem render={<EventLink href={`/e/${slug}/roles/${role.id}`} />}>
            <ShieldCheck />
            View permissions
          </DropdownMenuItem>
          {deletion && (
            <>
              <DropdownMenuItem
                onClick={() => {
                  setFormKey((k) => k + 1)
                  setRenaming(true)
                }}
              >
                <Pencil />
                Rename
              </DropdownMenuItem>
              <DropdownMenuItem
                variant="destructive"
                onClick={() => {
                  setFormKey((k) => k + 1)
                  setDeleting(true)
                }}
              >
                <Trash2 />
                Delete
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      {deletion && (
        <>
          <Dialog open={renaming} onOpenChange={setRenaming}>
            <DialogContent className="sm:max-w-md">
              <NameForm
                key={formKey}
                title={`Rename ${role.name}`}
                description="Everyone with this role keeps it, under the new name."
                submitText="Save"
                pendingText="Saving…"
                name={role.name}
                save={renameRole.bind(null, slug, role.id)}
                onSaved={() => setRenaming(false)}
              />
            </DialogContent>
          </Dialog>
          <Dialog open={deleting} onOpenChange={setDeleting}>
            <DialogContent className="sm:max-w-md">
              <DeleteRole key={formKey} slug={slug} role={role} {...deletion} onClose={() => setDeleting(false)} />
            </DialogContent>
          </Dialog>
        </>
      )}
    </>
  )
}

type NameFormProps = {
  title: string
  description: string
  submitText: string
  pendingText: string
  name?: string
  save: (state: RoleNameState, formData: FormData) => Promise<RoleNameState>
  onSaved: () => void
}

function NameForm({ title, description, submitText, pendingText, name, save, onSaved }: NameFormProps) {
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
function DeleteRole({
  slug,
  role,
  invites,
  invitesWillGive,
  refused,
  onClose,
}: Deletion & { slug: string; role: Role; onClose: () => void }) {
  const [error, setError] = useState<string>()
  const [pending, startTransition] = useTransition()
  const why = refused ?? error

  return (
    <>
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
        <Button variant="outline" disabled={pending} onClick={onClose}>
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
    </>
  )
}
