"use client"

import { useActionState, useState, useTransition } from "react"
import { MoreHorizontal, Plus, Power, PowerOff, Trash2 } from "lucide-react"
import { addRule, deleteRule, setRuleActive, type RuleState } from "@/app/actions/templates"
import { NativeSelect } from "@/components/native-select"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import type { Audience } from "@/lib/messages/audiences"
import { MAX_DAYS, TRIGGERS, audiencesFor, type Trigger } from "@/lib/messages/triggers"

type TemplateChoice = { key: string; name: string; audience: Audience }

export function AddRuleButton({ slug, templates }: { slug: string; templates: TemplateChoice[] }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus />
        Add automatic message
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <RuleForm slug={slug} templates={templates} onSaved={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  )
}

function RuleForm({ slug, templates, onSaved }: { slug: string; templates: TemplateChoice[]; onSaved: () => void }) {
  const [trigger, setTrigger] = useState<Trigger>("payment_recorded")
  const [templateKey, setTemplateKey] = useState<string>(TRIGGERS.payment_recorded.suggested)
  // Kept here, so that they stay when the form is refused.
  const [days, setDays] = useState("7")
  const [side, setSide] = useState("before")
  const [state, action, pending] = useActionState<RuleState, FormData>(async (previous, formData) => {
    const next = await addRule(slug, previous, formData)
    if (next?.status === "saved") onSaved()
    return next
  }, undefined)
  const { dated } = TRIGGERS[trigger]
  const fitting = templates.filter((t) => audiencesFor(trigger).includes(t.audience))

  return (
    <form action={action}>
      <DialogHeader>
        <DialogTitle>Add automatic message</DialogTitle>
        <DialogDescription>
          It goes out between 9:00 and 19:00, once to each person, and uses the event&apos;s SMS.
        </DialogDescription>
      </DialogHeader>
      <FieldGroup className="my-6">
        <Field>
          <FieldLabel htmlFor="rule-trigger">When</FieldLabel>
          <NativeSelect
            id="rule-trigger"
            name="trigger"
            value={trigger}
            onChange={(e) => {
              const next = e.target.value as Trigger
              setTrigger(next)
              setTemplateKey(TRIGGERS[next].suggested)
            }}
          >
            {Object.entries(TRIGGERS).map(([key, { name }]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        {dated && (
          <Field>
            <FieldLabel htmlFor="rule-days">Days</FieldLabel>
            <div className="flex gap-2">
              <Input
                id="rule-days"
                name="days"
                type="number"
                min={0}
                max={MAX_DAYS}
                value={days}
                onChange={(e) => setDays(e.target.value)}
                className="w-24"
                required
              />
              <NativeSelect name="side" aria-label="Before or after" value={side} onChange={(e) => setSide(e.target.value)}>
                <option value="before">days before</option>
                <option value="after">days after</option>
              </NativeSelect>
            </div>
          </Field>
        )}
        <Field>
          <FieldLabel htmlFor="rule-template">Message</FieldLabel>
          <NativeSelect id="rule-template" name="templateKey" value={templateKey} onChange={(e) => setTemplateKey(e.target.value)}>
            {!fitting.some((t) => t.key === templateKey) && <option value={templateKey}>Choose…</option>}
            {fitting.map((t) => (
              <option key={t.key} value={t.key}>
                {t.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        {state?.status === "error" && <FieldError>{state.error}</FieldError>}
      </FieldGroup>
      <DialogFooter>
        <Button type="submit" disabled={pending}>
          {pending ? "Adding…" : "Add"}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function RuleActions({ slug, rule }: { slug: string; rule: { id: string; active: boolean; when: string } }) {
  const [pending, startTransition] = useTransition()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for: ${rule.when}`} />}>
        <MoreHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto">
        <DropdownMenuItem disabled={pending} onClick={() => startTransition(() => setRuleActive(slug, rule.id, !rule.active))}>
          {rule.active ? <PowerOff /> : <Power />}
          {rule.active ? "Turn off" : "Turn on"}
        </DropdownMenuItem>
        <DropdownMenuItem
          variant="destructive"
          disabled={pending}
          onClick={() => startTransition(() => deleteRule(slug, rule.id))}
        >
          <Trash2 />
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
