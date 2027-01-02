"use client"

import { useActionState, useEffect, useRef, useState, useTransition, type ReactNode } from "react"
import { HandHeart, UserMinus, UserPlus } from "lucide-react"
import { putInGroup, searchForGroup, setGroupPledge, type GroupPledgeState } from "@/app/actions/groups"
import { AmountInput } from "@/components/amount-input"
import { FormField } from "@/components/form-field"
import { NativeSelect } from "@/components/native-select"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { FieldDescription, FieldError } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { formatAmount, parseAmount } from "@/lib/money"

/** A button with a dialog, whose content starts fresh every time it opens. */
function DialogButton({
  icon,
  label,
  variant,
  children,
}: {
  icon: ReactNode
  label: string
  variant?: "outline"
  children: (close: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [key, setKey] = useState(0)
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) setKey((k) => k + 1)
      }}
    >
      <DialogTrigger render={<Button variant={variant} />}>
        {icon}
        {label}
      </DialogTrigger>
      <DialogContent key={key} className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        {children(() => setOpen(false))}
      </DialogContent>
    </Dialog>
  )
}

export function AddPeopleButton({ slug, groupId, variant }: { slug: string; groupId: string; variant?: "outline" }) {
  return (
    <DialogButton icon={<UserPlus />} label="Add people" variant={variant}>
      {(close) => <AddPeople slug={slug} groupId={groupId} onDone={close} />}
    </DialogButton>
  )
}

type Found = Awaited<ReturnType<typeof searchForGroup>>

function AddPeople({ slug, groupId, onDone }: { slug: string; groupId: string; onDone: () => void }) {
  const [found, setFound] = useState<Found>()
  // Kept while searching for the next one.
  const [chosen, setChosen] = useState<Map<string, Found[number]>>(new Map())
  const [pending, startTransition] = useTransition()
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const latest = useRef(0)

  async function find(search: string) {
    const asked = ++latest.current
    const people = await searchForGroup(slug, groupId, search)
    // An earlier, slower search must not replace a later one.
    if (asked === latest.current) setFound(people)
  }
  useEffect(() => {
    timer.current = setTimeout(() => void find(""))
    return () => clearTimeout(timer.current)
    // Only when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const others = (found ?? []).filter((person) => !chosen.has(person.id))
  const row = (person: Found[number], checked: boolean) => (
    <Label key={person.id} className="flex items-center gap-3 px-3 py-2 font-normal">
      <Checkbox
        checked={checked}
        onCheckedChange={(next) =>
          setChosen((before) => {
            const after = new Map(before)
            if (next) after.set(person.id, person)
            else after.delete(person.id)
            return after
          })
        }
      />
      <span className="min-w-0 wrap-anywhere">
        <span className="font-medium">{person.name}</span>
        <span className="block text-muted-foreground">
          {[person.phone ?? "No phone", person.group && `now in ${person.group}`].filter(Boolean).join(" · ")}
        </span>
      </span>
    </Label>
  )

  return (
    <>
      <DialogHeader>
        <DialogTitle>Add people to the group</DialogTitle>
        <DialogDescription>Someone can be in one group at a time.</DialogDescription>
      </DialogHeader>
      <div className="my-4 grid gap-3">
        <Input
          aria-label="Search name or phone"
          placeholder="Search name or phone"
          autoComplete="off"
          onChange={(event) => {
            const typed = event.target.value
            clearTimeout(timer.current)
            timer.current = setTimeout(() => void find(typed), 300)
          }}
        />
        <div className="max-h-[45dvh] divide-y overflow-y-auto rounded-lg border">
          {[...chosen.values()].map((person) => row(person, true))}
          {others.map((person) => row(person, false))}
          {chosen.size + others.length === 0 && (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">{found ? "Nobody found." : "Loading…"}</p>
          )}
        </div>
      </div>
      <DialogFooter>
        <Button
          disabled={pending || chosen.size === 0}
          onClick={() =>
            startTransition(async () => {
              await putInGroup(slug, groupId, [...chosen.keys()])
              onDone()
            })
          }
        >
          {pending ? "Adding…" : chosen.size > 0 ? `Add ${chosen.size} ${chosen.size === 1 ? "person" : "people"}` : "Add people"}
        </Button>
      </DialogFooter>
    </>
  )
}

export function TakeOutButton({ slug, person }: { slug: string; person: { id: string; name: string } }) {
  const [pending, startTransition] = useTransition()
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      disabled={pending}
      aria-label={`Take ${person.name} out of the group`}
      title="Take out of the group"
      onClick={() => startTransition(() => putInGroup(slug, null, [person.id]))}
    >
      <UserMinus />
    </Button>
  )
}

type Group = {
  id: string
  name: string
  /** Amounts as they are typed. */
  total: string
  responsibleId: string
  people: { id: string; name: string; part: string }[]
}

export function GroupPledgeButton({ slug, group }: { slug: string; group: Group }) {
  return (
    <DialogButton icon={<HandHeart />} label={group.total ? "Change the pledge" : "Add a pledge"}>
      {(close) => <GroupPledgeForm slug={slug} group={group} onSaved={close} />}
    </DialogButton>
  )
}

function GroupPledgeForm({ slug, group, onSaved }: { slug: string; group: Group; onSaved: () => void }) {
  const [state, action, pending] = useActionState<GroupPledgeState, FormData>(async (previous, formData) => {
    const next = await setGroupPledge(slug, group.id, previous, formData)
    if (next?.status === "saved") onSaved()
    return next
  }, undefined)
  const failed = state?.status === "error" ? state : undefined
  const [typed, setTyped] = useState<Record<string, string>>(() => ({
    total: group.total,
    ...Object.fromEntries(group.people.map((p) => [`part:${p.id}`, p.part])),
  }))
  const [responsibleId, setResponsibleId] = useState(group.responsibleId)

  const others = group.people.filter((p) => p.id !== responsibleId)
  const responsible = group.people.find((p) => p.id === responsibleId)
  const amount = (name: string) => (typed[name] ? parseAmount(typed[name]) : 0) ?? 0
  const rest = amount("total") - others.reduce((sum, p) => sum + amount(`part:${p.id}`), 0)

  return (
    <form
      action={action}
      onChange={(event) => {
        const data = new FormData(event.currentTarget)
        setTyped((before) => ({ ...before, ...Object.fromEntries([...data].map(([name, value]) => [name, String(value)])) }))
      }}
    >
      <DialogHeader>
        <DialogTitle className="wrap-anywhere">What {group.name} pledges together</DialogTitle>
        <DialogDescription>It is counted once, as the pledges of its people.</DialogDescription>
      </DialogHeader>
      <div className="my-6 grid gap-4">
        <FormField
          id="total"
          label="Together, in shillings (TZS)"
          amount
          placeholder="1,000,000"
          defaultValue={failed?.values.total ?? group.total}
          error={failed?.totalError}
          autoComplete="off"
          autoFocus
          required
        />
        <div className="grid gap-2">
          <Label htmlFor="responsible">Who answers for it?</Label>
          <NativeSelect
            id="responsible"
            name="responsible"
            value={responsibleId}
            onChange={(event) => setResponsibleId(event.target.value)}
          >
            {group.people.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </NativeSelect>
        </div>
        {others.length > 0 && (
          <fieldset className="grid gap-3">
            <legend className="mb-2 text-sm font-medium">Parts of the others</legend>
            <FieldDescription>Leave empty for those who pay through {responsible?.name}.</FieldDescription>
            {others.map((p) => (
              <div key={p.id} className="grid grid-cols-2 items-center gap-3">
                <Label htmlFor={`part:${p.id}`} className="font-normal wrap-anywhere">
                  {p.name}
                </Label>
                <AmountInput
                  id={`part:${p.id}`}
                  name={`part:${p.id}`}
                  defaultValue={typed[`part:${p.id}`]}
                  autoComplete="off"
                />
              </div>
            ))}
          </fieldset>
        )}
        <p role="status" className={rest < 0 ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
          {rest < 0
            ? `The parts are ${formatAmount(-rest)} more than the total.`
            : `${responsible?.name} pledges the rest: ${formatAmount(rest)}.`}
        </p>
        {group.people.some((p) => p.part) && (
          <FormField
            id="reason"
            label="Why does the pledge change?"
            placeholder="The family agreed"
            defaultValue={failed?.values.reason}
            error={failed?.reasonError}
            autoComplete="off"
          />
        )}
        {failed?.formError && <FieldError>{failed.formError}</FieldError>}
      </div>
      <DialogFooter>
        <Button type="submit" disabled={pending || rest < 0}>
          {pending ? "Saving…" : "Save the pledge"}
        </Button>
      </DialogFooter>
    </form>
  )
}
