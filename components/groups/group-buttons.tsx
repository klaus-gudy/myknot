"use client"

import { useActionState, useState, useTransition } from "react"
import { MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react"
import { addUsualGroups, createGroup, deleteGroup, renameGroup, type GroupFormState } from "@/app/actions/groups"
import { FormField } from "@/components/form-field"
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
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"

function GroupForm({
  title,
  submitText,
  name,
  save,
  onSaved,
}: {
  title: string
  submitText: string
  name?: string
  save: (state: GroupFormState, formData: FormData) => Promise<GroupFormState>
  onSaved: () => void
}) {
  const [state, action, pending] = useActionState<GroupFormState, FormData>(async (previous, formData) => {
    const next = await save(previous, formData)
    if (next?.status === "saved") onSaved()
    return next
  }, undefined)
  const failed = state?.status === "error" ? state : undefined

  return (
    <form action={action}>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>People who belong together, such as a family or an office.</DialogDescription>
      </DialogHeader>
      <div className="my-6">
        <FormField
          id="name"
          label="Name"
          placeholder="Mushi family"
          defaultValue={failed?.name ?? name}
          error={failed?.error}
          maxLength={60}
          autoComplete="off"
          autoFocus
          required
        />
      </div>
      <DialogFooter>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : submitText}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function AddGroupButton({ slug, variant }: { slug: string; variant?: "outline" }) {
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
      <DialogTrigger render={<Button variant={variant} />}>
        <Plus />
        Add group
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <GroupForm
          key={formKey}
          title="Add a group"
          submitText="Add group"
          save={createGroup.bind(null, slug)}
          onSaved={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  )
}

export function UsualGroupsButton({ slug }: { slug: string }) {
  const [pending, startTransition] = useTransition()
  return (
    <Button disabled={pending} onClick={() => startTransition(() => addUsualGroups(slug))}>
      {pending ? "Adding…" : "Add Family, Friends and Colleagues"}
    </Button>
  )
}

export function GroupMenu({ slug, group }: { slug: string; group: { id: string; name: string; people: number } }) {
  const [open, setOpen] = useState<"rename" | "delete">()
  const [formKey, setFormKey] = useState(0)
  const [pending, startTransition] = useTransition()
  const close = () => setOpen(undefined)
  const dialog = (name: typeof open) => ({ open: open === name, onOpenChange: (next: boolean) => !next && close() })

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${group.name}`} />}>
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto">
          <DropdownMenuItem
            onClick={() => {
              setFormKey((k) => k + 1)
              setOpen("rename")
            }}
          >
            <Pencil />
            Rename
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onClick={() => setOpen("delete")}>
            <Trash2 />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog {...dialog("rename")}>
        <DialogContent className="sm:max-w-md">
          <GroupForm
            key={formKey}
            title="Rename the group"
            submitText="Save"
            name={group.name}
            save={renameGroup.bind(null, slug, group.id)}
            onSaved={close}
          />
        </DialogContent>
      </Dialog>

      <Dialog {...dialog("delete")}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="wrap-anywhere">Delete {group.name}?</DialogTitle>
            <DialogDescription>
              {group.people > 0
                ? `Its ${group.people === 1 ? "1 person stays" : `${group.people} people stay`}, without a group.`
                : "Nobody is in it."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={pending} onClick={close}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  await deleteGroup(slug, group.id)
                  close()
                })
              }
            >
              {pending ? "Deleting…" : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
