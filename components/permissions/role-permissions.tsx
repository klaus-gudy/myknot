"use client"

import { useState, useTransition } from "react"
import { addRolePermission, removeRolePermission } from "@/app/actions/roles"
import { PermissionEditor } from "@/components/permissions/permission-editor"
import { FieldError } from "@/components/ui/field"

/** Changes what a role allows. Each change is saved at once, for everyone who has the role. */
export function RolePermissions({
  slug,
  roleId,
  held,
  mine,
  isOnlyWay,
  empty,
}: {
  slug: string
  roleId: string
  held: string[]
  /** What the person using this may do, and so may change. */
  mine: string[]
  /** Nothing else lets them manage permissions, so they must not lock themselves out. */
  isOnlyWay: boolean
  empty: string
}) {
  const [error, setError] = useState<string>()
  const [pending, startTransition] = useTransition()

  const save = (action: typeof addRolePermission) => (permission: string) =>
    startTransition(async () => {
      const refused = await action(slug, roleId, permission)
      setError(refused?.error)
    })

  return (
    <div className="grid gap-4" aria-busy={pending}>
      <PermissionEditor
        held={held}
        mine={mine}
        empty={empty}
        locked={(p) =>
          p === "manage_permission" && isOnlyWay
            ? "Only this role lets you manage permissions, so you would lock yourself out."
            : undefined
        }
        onAdd={save(addRolePermission)}
        onRemove={save(removeRolePermission)}
      />
      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {pending && "Saving…"}
      </p>
      {error && <FieldError>{error}</FieldError>}
    </div>
  )
}
