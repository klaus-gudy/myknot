"use client"

import { useRef } from "react"
import { Plus, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from "@/components/ui/combobox"
import { PERMISSION_CHOICES, broughtBy, searchPermission, type Permission } from "@/lib/permissions"

type Choice = (typeof PERMISSION_CHOICES)[number]

/** Permissions, with a search to add more and a button to remove each. */
export function PermissionEditor({
  held,
  mine,
  empty,
  locked,
  covered,
  disabled = false,
  onAdd,
  onRemove,
}: {
  held: string[]
  /** What the person using this may do, and so may change. */
  mine: string[]
  /** Shown when nothing is held. */
  empty: string
  /** Another reason why one can't be removed, if there is one. */
  locked?: (permission: Permission) => string | undefined
  /** What else already gives a permission, so that adding it changes nothing. */
  covered?: (permission: string) => string | undefined
  disabled?: boolean
  onAdd: (permission: string) => void
  onRemove: (permission: string) => void
}) {
  const addButton = useRef<HTMLButtonElement>(null)
  const missing = PERMISSION_CHOICES.filter((choice) => !held.includes(choice.permission))
  const notMine = (permission: string) =>
    mine.includes(permission) ? undefined : "You can't change this, because you don't have it yourself."

  function whyKept(permission: Permission) {
    const parent = broughtBy(held, permission)
    return covered?.(permission) ?? (parent && `Comes with ${parent}.`) ?? notMine(permission) ?? locked?.(permission)
  }

  return (
    <div className="grid gap-4">
      <PermissionList
        held={held}
        empty={empty}
        note={whyKept}
        action={(choice) =>
          whyKept(choice.permission) === undefined && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Remove ${choice.permission}`}
              disabled={disabled}
              onClick={() => {
                // This button is about to go. Without this, keyboard users would start over.
                addButton.current?.focus()
                onRemove(choice.permission)
              }}
            >
              <X />
            </Button>
          )
        }
      />
      {missing.length > 0 && (
        <Combobox<Choice>
          items={missing}
          value={null}
          onValueChange={(choice) => choice && onAdd(choice.permission)}
          itemToStringLabel={(choice) => choice.permission}
          filter={(choice, query) => searchPermission(choice, query)}
          autoHighlight
        >
          <ComboboxTrigger
            ref={addButton}
            disabled={disabled}
            render={<Button variant="outline" size="sm" className="w-fit" />}
          >
            <Plus />
            Add permission
          </ComboboxTrigger>
          <ComboboxContent aria-label="Add permission">
            <ComboboxInput placeholder="Search permissions" aria-label="Search permissions" />
            <ComboboxEmpty>No permission matches.</ComboboxEmpty>
            <ComboboxList>
              {(choice: Choice) => {
                const why = covered?.(choice.permission) ?? notMine(choice.permission)
                return (
                  <ComboboxItem key={choice.permission} value={choice} disabled={why !== undefined}>
                    <span className="block font-medium">{choice.permission}</span>
                    <span className="block text-muted-foreground">{choice.description}</span>
                    {why && <span className="block">{why}</span>}
                  </ComboboxItem>
                )
              }}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>
      )}
    </div>
  )
}

/** What a role or a member may do, with what each permission means. */
export function PermissionList({
  held,
  empty,
  note,
  action,
}: {
  held: string[]
  empty: string
  note?: (permission: Permission) => string | undefined
  action?: (choice: Choice) => React.ReactNode
}) {
  const choices = PERMISSION_CHOICES.filter((choice) => held.includes(choice.permission))
  if (choices.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>
  return (
    <ul className="divide-y text-sm">
      {choices.map((choice) => (
        <li key={choice.permission} className="flex items-start justify-between gap-3 py-3 first:pt-0">
          <div>
            <p className="font-medium">{choice.permission}</p>
            <p className="text-muted-foreground">{choice.description}</p>
            {note?.(choice.permission) && <p>{note(choice.permission)}</p>}
          </div>
          {action?.(choice)}
        </li>
      ))}
    </ul>
  )
}
