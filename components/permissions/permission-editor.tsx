"use client"

import { useRef } from "react"
import { Check, Plus, X } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Combobox,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxGroupLabel,
  ComboboxInput,
  ComboboxItem,
  ComboboxItemIndicator,
  ComboboxList,
  ComboboxTrigger,
} from "@/components/ui/combobox"
import {
  PERMISSION_CHOICES,
  PERMISSION_LABELS,
  PERMISSION_MODULES,
  broughtBy,
  offeredPermissions,
  searchPermission,
  type Permission,
} from "@/lib/permissions"

type Choice = (typeof PERMISSION_CHOICES)[number]

/** Why a permission can't be changed: a few words for the list, and for some a line under the badges. */
type Fixed = { short: string; line?: string }

/** Badges for what is chosen, and a list to search and pick more. Saves nothing itself. */
export function PermissionEditor({
  saved,
  picked,
  mine,
  empty,
  locked,
  covered,
  disabled = false,
  onChange,
}: {
  /** What is stored now. Badges that aren't in it look new. */
  saved: string[]
  /** What was chosen. Those that come with one of them are shown too. */
  picked: string[]
  /** What the person using this may do, and so may change. */
  mine: string[]
  /** Shown when nothing is chosen. */
  empty: string
  /** Why one has to stay, if it does. */
  locked?: (permission: Permission) => string | undefined
  /** The roles that already give a permission, so that choosing it changes nothing. */
  covered?: (permission: Permission) => string | undefined
  disabled?: boolean
  onChange: (picked: string[]) => void
}) {
  const addButton = useRef<HTMLButtonElement>(null)
  const held = offeredPermissions(picked)
  const chosen = PERMISSION_CHOICES.filter((choice) => held.includes(choice.permission))

  function whyFixed(permission: Permission): Fixed | undefined {
    const roles = covered?.(permission)
    if (roles) return { short: `from ${roles}` }
    const parent = broughtBy(held, permission)
    if (parent) return { short: `comes with "${PERMISSION_LABELS[parent]}"` }
    if (!mine.includes(permission)) return { short: "you don't have it" }
    const lock = held.includes(permission) ? locked?.(permission) : undefined
    return lock ? { short: "has to stay", line: `"${PERMISSION_LABELS[permission]}" has to stay. ${lock}` } : undefined
  }

  function toggle(permission: Permission) {
    if (whyFixed(permission)) return
    onChange(held.includes(permission) ? picked.filter((p) => p !== permission) : [...picked, permission])
  }

  const fixed = chosen.flatMap(({ permission }) => whyFixed(permission) ?? [])
  const reasons = fixed.flatMap((why) => why.line ?? [])
  // One line for all of them: a role can hold dozens.
  if (fixed.length > reasons.length) {
    reasons.push("Those without a cross come with another one, or you don't have them yourself. “Add permission” says which.")
  }

  return (
    <div className="grid gap-3">
      <PermissionBadges
        held={held}
        empty={empty}
        isNew={(permission) => !saved.includes(permission)}
        action={(permission) =>
          whyFixed(permission) === undefined && (
            <button
              type="button"
              aria-label={`Remove ${PERMISSION_LABELS[permission]}`}
              disabled={disabled}
              className="-mr-2 flex size-7 items-center justify-center rounded-full outline-none hover:opacity-70 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              onClick={() => {
                // This button is about to go. Without this, keyboard users would start over.
                addButton.current?.focus()
                toggle(permission)
              }}
            >
              <X className="size-3.5" />
            </button>
          )
        }
      />
      {reasons.length > 0 && (
        <ul className="text-sm wrap-anywhere text-muted-foreground">
          {reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      )}
      <Combobox<Choice, true>
        multiple
        items={PERMISSION_MODULES}
        value={chosen}
        onValueChange={(next) => {
          const changed = PERMISSION_CHOICES.find((choice) => next.includes(choice) !== chosen.includes(choice))
          if (changed) toggle(changed.permission)
        }}
        itemToStringLabel={(choice) => PERMISSION_LABELS[choice.permission]}
        filter={(choice, query) => searchPermission(choice, query)}
        autoHighlight
      >
        <ComboboxTrigger
          ref={addButton}
          disabled={disabled}
          render={<Button type="button" variant="outline" size="sm" className="w-fit" />}
        >
          <Plus />
          Add permission
        </ComboboxTrigger>
        <ComboboxContent aria-label="Permissions" className="w-88">
          <ComboboxInput placeholder="Search permissions" aria-label="Search permissions" />
          <ComboboxEmpty>No permission matches.</ComboboxEmpty>
          <ComboboxList>
            {(group: (typeof PERMISSION_MODULES)[number]) => (
              <ComboboxGroup key={group.module} items={group.items}>
                <ComboboxGroupLabel>{group.module}</ComboboxGroupLabel>
                <ComboboxCollection>
                  {(choice: Choice) => {
                    const why = whyFixed(choice.permission)
                    return (
                      <ComboboxItem
                        key={choice.permission}
                        value={choice}
                        disabled={why !== undefined}
                        className="flex items-start gap-2"
                      >
                        <span className="flex h-5 w-4 shrink-0 items-center">
                          <ComboboxItemIndicator>
                            <Check className="size-4" />
                          </ComboboxItemIndicator>
                        </span>
                        <span>
                          <span className="block">{PERMISSION_LABELS[choice.permission]}</span>
                          {why && <span className="block text-xs text-muted-foreground">{why.short}</span>}
                        </span>
                      </ComboboxItem>
                    )
                  }}
                </ComboboxCollection>
              </ComboboxGroup>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </div>
  )
}

/** Permissions as badges, under the module they belong to. */
export function PermissionBadges({
  held,
  empty,
  isNew,
  action,
}: {
  held: string[]
  empty: string
  isNew?: (permission: Permission) => boolean
  action?: (permission: Permission) => React.ReactNode
}) {
  const modules = PERMISSION_MODULES.map(({ module, items }) => ({
    module,
    items: items.filter((choice) => held.includes(choice.permission)),
  })).filter(({ items }) => items.length > 0)
  if (modules.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>
  return (
    <div className="grid gap-4">
      {modules.map(({ module, items }) => (
        <section key={module} className="grid gap-1.5">
          <h3 className="text-sm font-medium">{module}</h3>
          <ul className="flex flex-wrap gap-2" aria-label={`${module} permissions`}>
            {items.map(({ permission }) => (
              <li key={permission} className="max-w-full">
                <Badge variant={isNew?.(permission) ? "default" : "secondary"} className="h-7 max-w-full px-2.5">
                  <span className="truncate">{PERMISSION_LABELS[permission]}</span>
                  {isNew?.(permission) && <span className="sr-only">, not saved yet</span>}
                  {action?.(permission)}
                </Badge>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
