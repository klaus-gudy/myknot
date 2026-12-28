"use client"

import { useState, useTransition } from "react"
import { Pencil } from "lucide-react"
import { setRolePermissions } from "@/app/actions/roles"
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
import { PERMISSION_CHOICES } from "@/lib/permissions"

type Props = {
  slug: string
  role: { id: string; name: string; memberCount: number }
  /** What the role allows now. */
  current: string[]
  /** What the person using the dialog may do, and so may change. */
  mine: string[]
  /** Nothing else lets them manage permissions, so they must not lock themselves out. */
  isOnlyWay: boolean
}

/** Changes what a role allows, for everyone who has it. */
export function RolePermissionsDialog(props: Props) {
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
        render={<Button variant="ghost" size="sm" aria-label={`Change permissions of ${props.role.name}`} />}
      >
        <Pencil />
        <span className="hidden lg:inline">Change</span>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <RolePermissionsForm key={formKey} {...props} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  )
}

function RolePermissionsForm({ slug, role, current, mine, isOnlyWay, onDone }: Props & { onDone: () => void }) {
  const [chosen, setChosen] = useState<string[]>(() =>
    PERMISSION_CHOICES.map((choice) => choice.permission).filter((p) => current.includes(p))
  )
  const [error, setError] = useState<string>()
  const [pending, startTransition] = useTransition()

  function save() {
    startTransition(async () => {
      const refused = await setRolePermissions(slug, role.id, chosen)
      if (refused) setError(refused.error)
      else onDone()
    })
  }

  const affected =
    role.memberCount === 0
      ? "Nobody has this role yet."
      : role.memberCount === 1
        ? "This changes the 1 member with this role."
        : `This changes all ${role.memberCount} members with this role.`

  return (
    <>
      <DialogHeader>
        <DialogTitle>Permissions of {role.name}</DialogTitle>
        <DialogDescription>{affected} To change one person, use the Members tab.</DialogDescription>
      </DialogHeader>
      <div className="my-6">
        <PermissionsChecklist
          chosen={chosen}
          onChange={(next) => {
            setError(undefined)
            setChosen(next)
          }}
          fixed={(p) =>
            p === "roles.manage" && isOnlyWay && current.includes(p)
              ? "Only this role lets you manage permissions, so you would lock yourself out."
              : undefined
          }
          mine={mine}
          disabled={pending}
        />
      </div>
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
