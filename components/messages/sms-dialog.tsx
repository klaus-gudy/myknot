"use client"

import { useEffect, useState, useTransition } from "react"
import { MessageSquareText } from "lucide-react"
import { previewSms, sendSms, setFollowUps, smsChoices } from "@/app/actions/messages"
import { NativeSelect } from "@/components/native-select"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Label } from "@/components/ui/label"
import type { PeopleList } from "@/lib/contributor-access"

type Preview = Awaited<ReturnType<typeof previewSms>>
type Choice = Awaited<ReturnType<typeof smsChoices>>[number]
type Person = { id: string; name: string }

/** Sends an SMS to all of the member's own people on this list whom it is for. */
export function SendSmsButton({ slug, list }: { slug: string; list: PeopleList }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <MessageSquareText />
        Send SMS
      </Button>
      <SmsDialog slug={slug} list={list} open={open} onOpenChange={setOpen} />
    </>
  )
}

/** Shows the text and what it uses before anything is sent. Without a person it is for everyone it fits. */
export function SmsDialog({
  slug,
  list,
  person,
  open,
  onOpenChange,
}: {
  slug: string
  list: PeopleList
  person?: Person
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Only there while open, so what it shows is always read again. */}
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <SmsSteps slug={slug} list={list} person={person} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

const FAILED = "This didn't load. Close it and try again."

function SmsSteps({ slug, list, person, onDone }: { slug: string; list: PeopleList; person?: Person; onDone: () => void }) {
  const isGuests = list === "guests"
  const [choices, setChoices] = useState<Choice[]>()
  // Guests get the next of the three reminders unless something else is chosen.
  const [templateKey, setTemplateKey] = useState("")
  const [language, setLanguage] = useState<"" | "SW" | "EN">("")
  const [preview, setPreview] = useState<Preview>()
  const [queued, setQueued] = useState<number>()
  const [error, setError] = useState<string>()
  const [pending, startTransition] = useTransition()
  const contributorId = person?.id
  const isChosen = isGuests || templateKey !== ""

  useEffect(() => {
    let current = true
    smsChoices(slug, list).then(
      (found) => current && setChoices(found),
      () => current && setError(FAILED),
    )
    return () => {
      current = false
    }
  }, [slug, list])

  useEffect(() => {
    if (!isChosen) return
    let current = true
    previewSms(slug, { templateKey: templateKey || undefined, language: language || undefined, contributorId }).then(
      (found) => current && setPreview(found),
      () => current && setError(FAILED),
    )
    return () => {
      current = false
    }
  }, [slug, templateKey, language, contributorId, isChosen])

  const title = person ? `Send an SMS to ${person.name}` : `Send SMS to your ${list}`

  if (queued !== undefined) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>{queued === 1 ? "1 SMS is on its way" : `${queued} SMS are on their way`}</DialogTitle>
          <DialogDescription>
            They go out between 9:00 and 19:00. Anyone the message no longer fits by then gets none.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button onClick={onDone}>Done</Button>
        </DialogFooter>
      </>
    )
  }

  if (!choices || (isGuests && !preview)) {
    return (
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        {error ? <FieldError>{error}</FieldError> : <DialogDescription>Loading…</DialogDescription>}
      </DialogHeader>
    )
  }

  const change = (apply: () => void) => {
    apply()
    setError(undefined)
    setPreview(undefined)
  }
  const skipped = Object.entries(preview?.skipped ?? {}).filter(([, count]) => count > 0)
  const tooMany = preview !== undefined && preview.parts > preview.left
  const canSend = Boolean(preview?.sample)
  const groups = [...new Set(choices.map((c) => c.category))]

  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          {!isChosen
            ? "Choose what to say."
            : !preview
              ? "Loading…"
              : preview.people === 0
                ? person
                  ? skipped.length > 0
                    ? `Not now: they are ${skipped[0][0]}.`
                    : "This message isn't for them."
                  : "Nobody can get this right now."
                : person
                  ? "Sent in your name."
                  : `${preview.people} ${preview.people === 1 ? "person gets" : "people get"} it, each with their own name.`}
        </DialogDescription>
      </DialogHeader>

      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <Field>
          <FieldLabel htmlFor="sms-template">Message</FieldLabel>
          <NativeSelect
            id="sms-template"
            value={templateKey}
            disabled={pending}
            onChange={(e) => change(() => setTemplateKey(e.target.value))}
          >
            <option value="">{isGuests ? "Next reminder" : "Choose…"}</option>
            {groups.map((group) => (
              <optgroup key={group} label={group}>
                {choices
                  .filter((c) => c.category === group)
                  .map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.name}
                    </option>
                  ))}
              </optgroup>
            ))}
          </NativeSelect>
        </Field>
        <Field>
          <FieldLabel htmlFor="sms-language">Language</FieldLabel>
          <NativeSelect
            id="sms-language"
            value={language}
            disabled={pending}
            onChange={(e) => change(() => setLanguage(e.target.value as typeof language))}
          >
            <option value="">{person ? "Theirs" : "Each their own"}</option>
            <option value="SW">Kiswahili</option>
            <option value="EN">English</option>
          </NativeSelect>
        </Field>
      </div>

      {preview?.sample && (
        <div className="grid gap-3">
          <p className="rounded-lg bg-muted p-3 text-sm wrap-anywhere whitespace-pre-line">{preview.sample}</p>
          {preview.askedLately && <p className="text-sm text-muted-foreground">They got this less than a week ago.</p>}
          <p className="text-sm text-muted-foreground">
            Uses {preview.parts} SMS. The event has {preview.left} left.
          </p>
        </div>
      )}

      {preview && preview.missing.length > 0 && (
        <p className="text-sm text-destructive wrap-anywhere">
          Without a value: {preview.missing.map((key) => `{{${key}}}`).join(", ")}. Some are filled in under Wedding details.
        </p>
      )}

      {!person && skipped.length > 0 && (
        <ul className="text-sm text-muted-foreground">
          {skipped.map(([why, count]) => (
            <li key={why}>
              {count} {why}
            </li>
          ))}
        </ul>
      )}

      {!person && isGuests && !templateKey && preview?.canSetFollowUps && (
        <Label className="items-start gap-2 font-normal">
          <Checkbox
            checked={preview.followUps}
            disabled={pending}
            onCheckedChange={(on) =>
              startTransition(async () => {
                await setFollowUps(slug, on)
                setPreview({ ...preview, followUps: on })
              })
            }
          />
          Remind guests again by itself after 7 days, twice at most. This is for the whole event.
        </Label>
      )}

      {error && <FieldError>{error}</FieldError>}
      {tooMany && <FieldError>The event doesn&apos;t have enough SMS left.</FieldError>}
      <DialogFooter>
        <Button variant="outline" disabled={pending} onClick={onDone}>
          {canSend ? "Cancel" : "Close"}
        </Button>
        {canSend && preview && (
          <Button
            disabled={pending || tooMany}
            onClick={() =>
              startTransition(async () => {
                const done = await sendSms(slug, {
                  templateKey: templateKey || undefined,
                  language: language || undefined,
                  contributorId,
                })
                if ("error" in done) setError(done.error)
                else setQueued(done.queued)
              })
            }
          >
            {pending ? "Sending…" : person ? "Send SMS" : `Send to ${preview.people}`}
          </Button>
        )}
      </DialogFooter>
    </>
  )
}
