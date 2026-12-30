"use client"

import { useActionState, useState, useTransition } from "react"
import { Archive, ArchiveRestore, Copy, MoreHorizontal, Plus, Power, PowerOff } from "lucide-react"
import { createTemplate, setTemplateState } from "@/app/actions/templates"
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
import { AUDIENCES, OWN_AUDIENCES } from "@/lib/messages/audiences"

export function NewTemplateButton({ slug }: { slug: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus />
        New message
      </Button>
      <TemplateDialog slug={slug} open={open} onOpenChange={setOpen} />
    </>
  )
}

/** Names a new template of the event's own, then opens it. With `copyOf` it starts with that one's texts. */
function TemplateDialog({
  slug,
  copyOf,
  open,
  onOpenChange,
}: {
  slug: string
  copyOf?: { key: string; name: string }
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <TemplateForm slug={slug} copyOf={copyOf} />
      </DialogContent>
    </Dialog>
  )
}

function TemplateForm({ slug, copyOf }: { slug: string; copyOf?: { key: string; name: string } }) {
  const [state, action, pending] = useActionState(createTemplate.bind(null, slug), undefined)
  return (
    <form action={action}>
      <DialogHeader>
        <DialogTitle>{copyOf ? `Copy “${copyOf.name}”` : "New message"}</DialogTitle>
        <DialogDescription>
          {copyOf ? "The copy is yours to change. The first one stays as it is." : "You write the text next."}
        </DialogDescription>
      </DialogHeader>
      <FieldGroup className="my-6">
        <Field data-invalid={state?.error ? true : undefined}>
          <FieldLabel htmlFor="template-name">Name</FieldLabel>
          <Input
            id="template-name"
            name="name"
            maxLength={60}
            defaultValue={copyOf ? `${copyOf.name} (copy)`.slice(0, 60) : ""}
            autoFocus
            required
          />
          {state?.error && <FieldError>{state.error}</FieldError>}
        </Field>
        {copyOf ? (
          <input type="hidden" name="copyOf" value={copyOf.key} />
        ) : (
          <Field>
            <FieldLabel htmlFor="template-audience">Goes to</FieldLabel>
            <NativeSelect id="template-audience" name="audience" defaultValue="contributors">
              {OWN_AUDIENCES.map((audience) => (
                <option key={audience} value={audience}>
                  {AUDIENCES[audience]}
                </option>
              ))}
            </NativeSelect>
          </Field>
        )}
      </FieldGroup>
      <DialogFooter>
        <Button type="submit" disabled={pending}>
          {pending ? "Creating…" : copyOf ? "Copy" : "Create"}
        </Button>
      </DialogFooter>
    </form>
  )
}

/** Copy, turn on or off, and archive. For those who may edit templates. */
export function TemplateActions({
  slug,
  template,
}: {
  slug: string
  template: { key: string; name: string; own: boolean; active: boolean; archived: boolean; canSend: boolean }
}) {
  const [copying, setCopying] = useState(false)
  const [pending, startTransition] = useTransition()
  const { key, name, own, active, archived, canSend } = template
  const change = (to: Parameters<typeof setTemplateState>[2]) => startTransition(() => setTemplateState(slug, key, to))
  if (!canSend) return null

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${name}`} />}>
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto">
          <DropdownMenuItem onClick={() => setCopying(true)}>
            <Copy />
            Copy
          </DropdownMenuItem>
          {!archived && (
            <DropdownMenuItem disabled={pending} onClick={() => change(active ? "off" : "on")}>
              {active ? <PowerOff /> : <Power />}
              {active ? "Turn off" : "Turn on"}
            </DropdownMenuItem>
          )}
          {own && (
            <DropdownMenuItem
              variant={archived ? "default" : "destructive"}
              disabled={pending}
              onClick={() => change(archived ? "unarchive" : "archive")}
            >
              {archived ? <ArchiveRestore /> : <Archive />}
              {archived ? "Bring back" : "Archive"}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <TemplateDialog slug={slug} copyOf={{ key, name }} open={copying} onOpenChange={setCopying} />
    </>
  )
}
