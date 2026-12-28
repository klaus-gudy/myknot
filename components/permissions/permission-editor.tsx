"use client"

import { useRef } from "react"
import { Check, Plus, X } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxItemIndicator,
  ComboboxList,
  ComboboxTrigger,
} from "@/components/ui/combobox"
import { PERMISSION_CHOICES, broughtBy, offeredPermissions, searchPermission, type Permission } from "@/lib/permissions"

type Choice = (typeof PERMISSION_CHOICES)[number]

/** Why a permission can't be changed: a few words for the list, and a line for under the tags. */
type Fixed = { short: string; line: string }

/** Tags for what is chosen, and a list to search and pick more. Saves nothing itself. */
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
  /** What is stored now. Tags that aren't in it look new. */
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
    if (roles) return { short: `from ${roles}`, line: `${permission} comes with ${roles}.` }
    const parent = broughtBy(held, permission)
    if (parent) return { short: `with ${parent}`, line: `${permission} comes with ${parent}.` }
    if (!mine.includes(permission)) {
      return { short: "you don't have it", line: `${permission} can't be changed, because you don't have it yourself.` }
    }
    const lock = held.includes(permission) ? locked?.(permission) : undefined
    return lock ? { short: "has to stay", line: `${permission} has to stay. ${lock}` } : undefined
  }

  function toggle(permission: Permission) {
    if (whyFixed(permission)) return
    onChange(held.includes(permission) ? picked.filter((p) => p !== permission) : [...picked, permission])
  }

  const reasons = chosen.flatMap(({ permission }) => whyFixed(permission)?.line ?? [])

  return (
    <div className="grid gap-3">
      <PermissionTags
        held={held}
        empty={empty}
        isNew={(permission) => !saved.includes(permission)}
        action={(permission) =>
          whyFixed(permission) === undefined && (
            <button
              type="button"
              aria-label={`Remove ${permission}`}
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
        items={PERMISSION_CHOICES}
        value={chosen}
        onValueChange={(next) => {
          const changed = PERMISSION_CHOICES.find((choice) => next.includes(choice) !== chosen.includes(choice))
          if (changed) toggle(changed.permission)
        }}
        itemToStringLabel={(choice) => choice.permission}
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
            {(choice: Choice) => {
              const why = whyFixed(choice.permission)
              return (
                <ComboboxItem
                  key={choice.permission}
                  value={choice}
                  disabled={why !== undefined}
                  className="flex items-center gap-2"
                >
                  <span className="flex size-4 shrink-0 items-center">
                    <ComboboxItemIndicator>
                      <Check className="size-4" />
                    </ComboboxItemIndicator>
                  </span>
                  <span className="shrink-0">{choice.permission}</span>
                  {why && <span className="ml-auto truncate text-xs text-muted-foreground">{why.short}</span>}
                </ComboboxItem>
              )
            }}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
      <PermissionMeanings />
    </div>
  )
}

/** Permissions as tags. */
export function PermissionTags({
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
  const choices = PERMISSION_CHOICES.filter((choice) => held.includes(choice.permission))
  if (choices.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Permissions">
      {choices.map(({ permission }) => (
        <li key={permission}>
          <Badge variant={isNew?.(permission) ? "default" : "secondary"} className="h-7 px-2.5">
            {permission}
            {isNew?.(permission) && <span className="sr-only">, not saved yet</span>}
            {action?.(permission)}
          </Badge>
        </li>
      ))}
    </ul>
  )
}

/** What every tag allows, for those who want to know. */
export function PermissionMeanings() {
  return (
    <details className="text-sm">
      <summary className="w-fit cursor-pointer text-muted-foreground underline-offset-4 hover:underline">
        What do these mean?
      </summary>
      <dl className="mt-3 grid gap-3">
        {PERMISSION_CHOICES.map(({ permission, description }) => (
          <div key={permission}>
            <dt className="font-medium">{permission}</dt>
            <dd className="text-muted-foreground">{description}</dd>
          </div>
        ))}
      </dl>
    </details>
  )
}
