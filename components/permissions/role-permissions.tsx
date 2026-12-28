"use client"

import { useState, useTransition } from "react"
import { changeRolePermissions } from "@/app/actions/roles"
import { PermissionEditor } from "@/components/permissions/permission-editor"
import { Button } from "@/components/ui/button"
import { FieldError } from "@/components/ui/field"
import { offeredPermissions } from "@/lib/permissions"

/** Chooses what a role allows. Nothing is stored until "Save", and then for everyone who has the role. */
export function RolePermissions({
  slug,
  roleId,
  saved,
  mine,
  isOnlyWay,
  memberCount,
  empty,
}: {
  slug: string
  roleId: string
  /** What the role allows now. */
  saved: string[]
  /** What the person using this may do, and so may change. */
  mine: string[]
  /** Nothing else lets them manage permissions, so they must not lock themselves out. */
  isOnlyWay: boolean
  memberCount: number
  empty: string
}) {
  // Null until something is changed, so that what is stored shows, also after saving.
  const [draft, setDraft] = useState<string[] | null>(null)
  const [message, setMessage] = useState("")
  const [error, setError] = useState<string>()
  const [pending, startTransition] = useTransition()

  const picked = draft ?? saved
  const held = offeredPermissions(picked)
  const added = held.filter((p) => !saved.includes(p))
  const removed = saved.filter((p) => !held.some((h) => h === p))
  const changed = added.length > 0 || removed.length > 0

  function change(next: string[] | null) {
    setDraft(next)
    setMessage("")
    setError(undefined)
  }

  function save() {
    startTransition(async () => {
      const refused = await changeRolePermissions(slug, roleId, { added, removed })
      startTransition(() => {
        change(refused ? picked : null)
        if (refused) setError(refused.error)
        else setMessage("Saved.")
      })
    })
  }

  return (
    <div className="grid gap-4" aria-busy={pending}>
      <PermissionEditor
        saved={saved}
        picked={picked}
        mine={mine}
        empty={empty}
        locked={(p) =>
          p === "manage_permission" && isOnlyWay
            ? "Only this role lets you manage permissions, so you would lock yourself out."
            : undefined
        }
        disabled={pending}
        onChange={change}
      />
      {error && <FieldError>{error}</FieldError>}
      {changed && (
        <div className="flex flex-wrap items-center gap-2 border-t pt-4">
          <Button disabled={pending} onClick={save}>
            {pending ? "Saving…" : "Save"}
          </Button>
          <Button variant="outline" disabled={pending} onClick={() => change(null)}>
            Cancel
          </Button>
          <p className="text-sm text-muted-foreground">
            {memberCount === 0
              ? "Nobody has this role yet."
              : `Changes what ${memberCount === 1 ? "1 member" : `${memberCount} members`} may do.`}
          </p>
        </div>
      )}
      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {message}
      </p>
    </div>
  )
}
