"use client"

import { useState, useTransition } from "react"
import { moveContributor } from "@/app/actions/contributors"
import { Button } from "@/components/ui/button"
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { NOT_ASSIGNED } from "@/lib/contributor-views"

/** Chooses which member a contributor belongs to, shown inside a dialog. */
export function MoveContributorForm({
  slug,
  contributor,
  collectors,
  onDone,
}: {
  slug: string
  contributor: { id: string; name: string; collectorId: string | null }
  collectors: { userId: string; name: string }[]
  onDone: () => void
}) {
  const now = contributor.collectorId ?? NOT_ASSIGNED
  const items = [
    ...collectors.map((member) => ({ value: member.userId, label: member.name })),
    { value: NOT_ASSIGNED, label: "Not assigned" },
  ]
  // Their member may have left or stopped collecting, and so not be a choice.
  const [chosen, setChosen] = useState<string | null>(items.some((item) => item.value === now) ? now : null)
  const [error, setError] = useState<string>()
  const [pending, startTransition] = useTransition()

  function save() {
    startTransition(async () => {
      const refused = await moveContributor(slug, contributor.id, chosen === NOT_ASSIGNED ? null : chosen)
      if (refused) setError(refused.error)
      else onDone()
    })
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Move {contributor.name}</DialogTitle>
        <DialogDescription>
          The member you choose will see them and their payments. The one who has them now may no longer see them.
        </DialogDescription>
      </DialogHeader>
      <Field className="my-6">
        <FieldLabel htmlFor="move-to">Collected by</FieldLabel>
        <Select
          items={items}
          value={chosen}
          onValueChange={(value) => {
            setError(undefined)
            setChosen(value)
          }}
        >
          <SelectTrigger id="move-to" className="w-full">
            <SelectValue placeholder="Choose a member" />
          </SelectTrigger>
          <SelectContent>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {error && <FieldError>{error}</FieldError>}
      </Field>
      <DialogFooter>
        <Button variant="outline" disabled={pending} onClick={onDone}>
          Cancel
        </Button>
        <Button disabled={pending || chosen === null || chosen === now} onClick={save}>
          {pending ? "Moving…" : "Move"}
        </Button>
      </DialogFooter>
    </>
  )
}
