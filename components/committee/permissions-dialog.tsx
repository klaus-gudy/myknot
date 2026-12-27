"use client"

import { useState, useTransition } from "react"
import { KeyRound } from "lucide-react"
import { setExtraPermissions } from "@/app/actions/members"
import { PermissionsChecklist } from "@/components/committee/permissions-checklist"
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
import { FieldError } from "@/components/ui/field"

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
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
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
      <PermissionsChecklist
        chosen={chosen}
        onChange={(next) => {
          setError(undefined)
          setChosen(next)
        }}
        fixed={(p) => (fromRole.includes(p) ? `Comes with the ${member.roleName} role.` : undefined)}
        mine={mine}
        disabled={pending}
      />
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
