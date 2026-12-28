"use client"

import { useState, useTransition } from "react"
import { KeyRound } from "lucide-react"
import { setExtraPermissions, setMemberRoles } from "@/app/actions/members"
import { PermissionEditor } from "@/components/permissions/permission-editor"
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
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import { combinePermissions, offeredPermissions } from "@/lib/permissions"

/** A role as someone who may give roles needs it. */
export type RoleChoice = {
  id: string
  name: string
  /** Why they can't give or remove it, if they can't. */
  refused?: string
}

type Props = {
  slug: string
  member: { id: string; name: string; roleIds: string[] }
  /** The event's roles. Null for someone who may not change members' roles. */
  roles: RoleChoice[] | null
  /** Null for someone who may not give permissions. */
  extras: {
    /** Permissions given to this member on top of their roles. */
    given: string[]
    /** What each role allows. */
    allowedBy: { id: string; name: string; permissions: string[] }[]
    /** What the person using the dialog may do, and so may give. */
    mine: string[]
  } | null
}

const same = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x))

/** What one member may do: their roles, and permissions only they have. */
export function AccessDialog(props: Props) {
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
      <DialogTrigger render={<Button variant="ghost" size="sm" aria-label={`Access for ${props.member.name}`} />}>
        <KeyRound />
        <span className="hidden lg:inline">Access</span>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <AccessForm key={formKey} {...props} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  )
}

function AccessForm({ slug, member, roles, extras, onDone }: Props & { onDone: () => void }) {
  const [roleIds, setRoleIds] = useState(member.roleIds)
  const given = offeredPermissions(extras?.given ?? [])
  const [chosen, setChosen] = useState(given)
  const [error, setError] = useState<string>()
  const [pending, startTransition] = useTransition()

  function change(permissions: string[]) {
    setError(undefined)
    setChosen(offeredPermissions(permissions))
  }

  // Follows the ticks above, so an extra shows as covered as soon as a role covers it.
  const heldRoles = (extras?.allowedBy ?? []).filter((role) => roleIds.includes(role.id))
  const coveredBy = (permission: string) => {
    const names = heldRoles.filter((r) => combinePermissions(r.permissions).includes(permission)).map((r) => r.name)
    return names.length > 0 ? `Comes with ${names.join(" and ")}.` : undefined
  }

  function save() {
    startTransition(async () => {
      const newRoles = !same(roleIds, member.roleIds)
      const rolesRefused = newRoles ? await setMemberRoles(slug, member.id, roleIds) : undefined
      if (rolesRefused) return setError(rolesRefused.error)
      const extrasRefused = same(chosen, given) ? undefined : await setExtraPermissions(slug, member.id, chosen)
      if (extrasRefused) return setError(`${newRoles ? "The roles were saved. " : ""}${extrasRefused.error}`)
      onDone()
    })
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Access for {member.name}</DialogTitle>
        <DialogDescription>They may do everything any of their roles allows.</DialogDescription>
      </DialogHeader>
      <div className="my-6 flex flex-col gap-8">
        {roles && (
          <FieldSet>
            <FieldLegend>Roles</FieldLegend>
            <FieldGroup className="gap-4">
              {roles.map((role) => (
                <Field key={role.id} orientation="horizontal">
                  <Checkbox
                    id={`role-${role.id}`}
                    checked={roleIds.includes(role.id)}
                    disabled={role.refused !== undefined || pending}
                    onCheckedChange={(checked) => {
                      setError(undefined)
                      setRoleIds(checked ? [...roleIds, role.id] : roleIds.filter((id) => id !== role.id))
                    }}
                  />
                  <FieldContent>
                    <FieldLabel htmlFor={`role-${role.id}`}>{role.name}</FieldLabel>
                    {role.refused && <FieldDescription>{role.refused}</FieldDescription>}
                  </FieldContent>
                </Field>
              ))}
            </FieldGroup>
          </FieldSet>
        )}
        {extras && (
          <FieldSet>
            <FieldLegend>Extra permissions</FieldLegend>
            <FieldDescription>Only for {member.name}. They stay when their roles change.</FieldDescription>
            <PermissionEditor
              held={chosen}
              mine={extras.mine}
              empty="None. They may do only what their roles allow."
              covered={coveredBy}
              disabled={pending}
              onAdd={(permission) => change([...chosen, permission])}
              onRemove={(permission) => change(chosen.filter((p) => p !== permission))}
            />
          </FieldSet>
        )}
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
