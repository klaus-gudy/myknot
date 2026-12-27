"use client"

import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { PERMISSION_CHOICES } from "@/lib/permissions"

/** Tick boxes for what a role or a member may do. Ones that can't be changed say why. */
export function PermissionsChecklist({
  chosen,
  onChange,
  fixed,
  mine,
  disabled,
}: {
  chosen: string[]
  onChange: (chosen: string[]) => void
  /** Why a permission has to stay ticked, if it does. */
  fixed: (permission: string) => string | undefined
  /** What the person using this may do, and so may change. */
  mine: string[]
  disabled: boolean
}) {
  return (
    <FieldGroup className="my-6 gap-4">
      {PERMISSION_CHOICES.map(({ permission, label, description }) => {
        const staysTicked = fixed(permission)
        const parent = PERMISSION_CHOICES.find((p) => p.comesWith === permission && chosen.includes(p.permission))
        const note =
          staysTicked ??
          (mine.includes(permission)
            ? parent && `Comes with "${parent.label}".`
            : "You can't change this, because you don't have it yourself.")
        return (
          <Field key={permission} orientation="horizontal">
            <Checkbox
              id={`permission-${permission}`}
              checked={staysTicked !== undefined || parent !== undefined || chosen.includes(permission)}
              disabled={note !== undefined || disabled}
              onCheckedChange={(checked) =>
                onChange(checked ? [...chosen, permission] : chosen.filter((p) => p !== permission))
              }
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
  )
}
