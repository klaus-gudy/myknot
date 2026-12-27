"use client"

import { useState, useTransition } from "react"
import { KeyRound } from "lucide-react"
import { setExtraPermissions } from "@/app/actions/members"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Field, FieldContent, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { PERMISSION_CHOICES } from "@/lib/permissions"

type Props = {
  slug: string
  member: { id: string; name: string; roleName: string }
  /** What the member's role already allows. */
  fromRole: string[]
  /** Permissions given to this member on top of their role. */
  extra: string[]
  /** What the person using the dialog may do, and so may give. */
  mine: string[]
}

/** Gives one member permissions on top of their role, without changing the role. */
export function PermissionsDialog(props: Props) {
  const [open, setOpen] = useState(false)
  // A fresh form every time the dialog opens.
  const [formKey, setFormKey] = useState(0)

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) setFormKey((k) => k + 1)
      }}
    >
      <DialogTrigger
        render={<Button variant="ghost" size="sm" aria-label={`Permissions for ${props.member.name}`} />}
      >
        <KeyRound />
        <span className="hidden lg:inline">Permissions</span>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <PermissionsForm key={formKey} {...props} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  )
}

function PermissionsForm({ slug, member, fromRole, extra, mine, onDone }: Props & { onDone: () => void }) {
  const [chosen, setChosen] = useState(() => extra.filter((p) => !fromRole.includes(p)))
  const [error, setError] = useState<string>()
  const [pending, startTransition] = useTransition()

  function save() {
    startTransition(async () => {
      const refused = await setExtraPermissions(slug, member.id, chosen)
      if (refused) setError(refused.error)
      else onDone()
    })
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Permissions for {member.name}</DialogTitle>
        <DialogDescription>
          Extra permissions are only for {member.name}. Their role stays {member.roleName}.
        </DialogDescription>
      </DialogHeader>
      <FieldGroup className="my-6 gap-4">
        {PERMISSION_CHOICES.map(({ permission, label, description }) => {
          const inRole = fromRole.includes(permission)
          const parent = PERMISSION_CHOICES.find((p) => p.comesWith === permission && chosen.includes(p.permission))
          const missing = !mine.includes(permission)
          const note = inRole
            ? `Comes with the ${member.roleName} role.`
            : missing
              ? "You can't change this, because you don't have it yourself."
              : parent
                ? `Comes with "${parent.label}".`
                : undefined
          return (
            <Field key={permission} orientation="horizontal">
              <Checkbox
                id={`permission-${permission}`}
                checked={inRole || parent !== undefined || chosen.includes(permission)}
                disabled={note !== undefined || pending}
                onCheckedChange={(checked) => {
                  setError(undefined)
                  setChosen((now) => (checked ? [...now, permission] : now.filter((p) => p !== permission)))
                }}
              />
              <FieldContent>
                <FieldLabel htmlFor={`permission-${permission}`}>{label}</FieldLabel>
                <FieldDescription>
                  {description}
                  {note && <span className="block text-foreground">{note}</span>}
                </FieldDescription>
              </FieldContent>
            </Field>
          )
        })}
      </FieldGroup>
      {error && <FieldError className="mb-4">{error}</FieldError>}
      <DialogFooter>
        <Button variant="outline" disabled={pending} onClick={onDone}>
          Cancel
        </Button>
        <Button disabled={pending} onClick={save}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </DialogFooter>
    </>
  )
}
