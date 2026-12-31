"use client"

import { useState, useTransition } from "react"
import { KeyRound, MoreHorizontal, UserMinus } from "lucide-react"
import { removeMember } from "@/app/actions/members"
import { AccessDialog, type Props as AccessProps } from "@/components/committee/access-dialog"
import { NativeSelect } from "@/components/native-select"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"

type Remove = {
  /** How many guests and contributors they collect from. */
  people: number
  /** The members who can have them next. Null for someone who may not move people. */
  receivers: { userId: string; name: string }[] | null
}

/** The menu at the end of a member's row. `remove` is null for someone who may not remove them. */
export function MemberMenu({ remove, ...access }: AccessProps & { remove: Remove | null }) {
  const [changing, setChanging] = useState(false)
  const [removing, setRemoving] = useState(false)
  // Fresh forms every time a dialog opens.
  const [formKey, setFormKey] = useState(0)
  const canChange = access.roles !== null || access.extras !== null
  if (!canChange && !remove) return null

  const open = (show: (open: boolean) => void) => () => {
    setFormKey((k) => k + 1)
    show(true)
  }
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${access.member.name}`} />}>
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto">
          {canChange && (
            <DropdownMenuItem onClick={open(setChanging)}>
              <KeyRound />
              Access
            </DropdownMenuItem>
          )}
          {remove && (
            <DropdownMenuItem variant="destructive" onClick={open(setRemoving)}>
              <UserMinus />
              Remove
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <AccessDialog key={`access-${formKey}`} {...access} open={changing} onOpenChange={setChanging} />
      {remove && (
        <Dialog open={removing} onOpenChange={setRemoving}>
          <DialogContent className="sm:max-w-md">
            <RemoveForm key={formKey} slug={access.slug} member={access.member} {...remove} onDone={() => setRemoving(false)} />
          </DialogContent>
        </Dialog>
      )}
    </>
  )
}

function RemoveForm({ slug, member, people, receivers, onDone }: Remove & Pick<AccessProps, "slug" | "member"> & { onDone: () => void }) {
  const [giveTo, setGiveTo] = useState("")
  const [error, setError] = useState<string>()
  const [pending, startTransition] = useTransition()
  const count = people === 1 ? "1 person" : `${people} people`

  return (
    <>
      <DialogHeader>
        <DialogTitle>Remove {member.name}?</DialogTitle>
        <DialogDescription>
          They can&apos;t open this event any more, and their pledge link and open invites stop working. What they recorded stays.
          You can invite them again.
        </DialogDescription>
      </DialogHeader>
      {people > 0 && (
        <Field className="my-6">
          <FieldLabel htmlFor="give-to">{count} they collect from</FieldLabel>
          {receivers ? (
            <NativeSelect id="give-to" value={giveTo} onChange={(event) => setGiveTo(event.target.value)}>
              <option value="">Leave without a member</option>
              {receivers.map(({ userId, name }) => (
                <option key={userId} value={userId}>
                  Give to {name}
                </option>
              ))}
            </NativeSelect>
          ) : (
            <FieldDescription>They stay in the event without a member, until someone moves them.</FieldDescription>
          )}
        </Field>
      )}
      {error && <FieldError className="mb-4">{error}</FieldError>}
      <DialogFooter>
        <Button variant="outline" disabled={pending} onClick={onDone}>
          Cancel
        </Button>
        <Button
          variant="destructive"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const refused = await removeMember(slug, member.id, giveTo || null)
              if (refused) setError(refused.error)
              else onDone()
            })
          }
        >
          {pending ? "Removing…" : "Remove"}
        </Button>
      </DialogFooter>
    </>
  )
}
