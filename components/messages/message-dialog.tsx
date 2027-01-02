"use client"

import { useEffect, useRef, useState, useTransition } from "react"
import { MessageCircle, MessageSquareText, Send } from "lucide-react"
import { openedWhatsApp, previewSms, sendMessages, setFollowUps, smsChoices } from "@/app/actions/messages"
import { ensurePledgeLink } from "@/app/actions/pledges"
import { NativeSelect } from "@/components/native-select"
import { Button, buttonVariants } from "@/components/ui/button"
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
import type { MessageChannel } from "@/lib/generated/prisma/client"

const CHANNELS: Record<MessageChannel, string> = { SMS: "SMS", EMAIL: "Email", WHATSAPP: "My own WhatsApp" }

/** What the button that opens this is called. */
export const sendTitle = (ways: MessageChannel[]) =>
  ways.length > 1 ? "Send message" : ways[0] === "EMAIL" ? "Send email" : "Send SMS"

/** "1 SMS", "3 SMS", "1 email" or "3 emails". */
const counted = (count: number, channel: MessageChannel) =>
  `${count} ${channel !== "EMAIL" ? "SMS" : count === 1 ? "email" : "emails"}`

type Preview = Awaited<ReturnType<typeof previewSms>>
type Choice = Awaited<ReturnType<typeof smsChoices>>[number]
type Person = { id: string; name: string }

type Asked = { templateKey?: string; language?: "SW" | "EN" }

/** Writes to all of the member's own contributors whom it is for. */
export function SendButton({ slug, ways }: { slug: string; ways: MessageChannel[] }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <MessageSquareText />
        {sendTitle(ways)}
      </Button>
      <MessageDialog slug={slug} list="contributors" ways={ways} open={open} onOpenChange={setOpen} />
    </>
  )
}

/** Invites all of the member's own guests who are due. The label says so to those who also see others' guests. */
export function InviteButton({ slug, ways, seesOthers }: { slug: string; ways: MessageChannel[]; seesOthers: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <Send />
        {seesOthers ? "Invite all mine" : "Invite all"}
      </Button>
      <MessageDialog slug={slug} list="guests" ways={ways} open={open} onOpenChange={setOpen} />
    </>
  )
}

type Target = {
  slug: string
  list: PeopleList
  /** How the member may send it. The first one is chosen at first. */
  ways: MessageChannel[]
  person?: Person
  /** The ones who were ticked. Without them or a person it is for everyone it fits. */
  ids?: string[]
}

/** Shows the text and what it uses before anything is sent. */
export function MessageDialog({
  open,
  onOpenChange,
  onFinished,
  ...target
}: Target & {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Called when it closes after the messages went out. */
  onFinished?: () => void
}) {
  const finished = useRef(false)
  const change = (next: boolean) => {
    onOpenChange(next)
    if (!next && finished.current) {
      finished.current = false
      onFinished?.()
    }
  }
  return (
    <Dialog open={open} onOpenChange={change}>
      {/* Only there while open, so what it shows is always read again. */}
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <MessageSteps {...target} onSent={() => (finished.current = true)} onDone={() => change(false)} />
      </DialogContent>
    </Dialog>
  )
}

const FAILED = "This didn't load. Close it and try again."

function MessageSteps({ slug, list, ways, person, ids, onSent, onDone }: Target & { onSent: () => void; onDone: () => void }) {
  const isGuests = list === "guests"
  const [channel, setChannel] = useState(ways[0])
  const isWhatsApp = channel === "WHATSAPP"
  // Those to go through on WhatsApp, one chat after another.
  const [walk, setWalk] = useState<string[]>()
  const [opened, setOpened] = useState(false)
  // The ticked ones can't change while this is open, but the list is a new one at each render.
  const [contributorIds] = useState(ids)
  const [ready, setReady] = useState(false)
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
    // Only those who can have a link may use WhatsApp. It has to be there before the text is written.
    const link = ways.includes("WHATSAPP") ? ensurePledgeLink(slug) : Promise.resolve()
    link.then(
      () => current && setReady(true),
      () => current && setError(FAILED),
    )
    return () => {
      current = false
    }
    // `ways` is a new list at each render and never changes while this is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, list])

  useEffect(() => {
    if (!isChosen || !ready) return
    let current = true
    previewSms(slug, {
      templateKey: templateKey || undefined,
      language: language || undefined,
      contributorId,
      contributorIds,
      channel,
    }).then(
      (found) => current && setPreview(found),
      () => current && setError(FAILED),
    )
    return () => {
      current = false
    }
  }, [slug, templateKey, language, contributorId, contributorIds, channel, isChosen, ready])

  const asked: Asked = { templateKey: templateKey || undefined, language: language || undefined }
  const title = !isGuests
    ? person
      ? `${sendTitle(ways)} to ${person.name}`
      : `${sendTitle(ways)} to your contributors`
    : person
      ? `Invite ${person.name} to pledge`
      : ids
        ? `Invite ${ids.length} ${ids.length === 1 ? "guest" : "guests"} to pledge`
        : "Invite your guests to pledge"

  if (walk) return <WhatsAppWalk slug={slug} ids={walk} asked={asked} onSent={onSent} onDone={onDone} />
  if (opened && person) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>The chat with {person.name} is open</DialogTitle>
          <DialogDescription>Press send in WhatsApp. myknot can&apos;t see whether you did.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button onClick={onDone}>Done</Button>
        </DialogFooter>
      </>
    )
  }

  if (queued !== undefined) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>{`${counted(queued, channel)} ${queued === 1 ? "is on its way" : "are on their way"}`}</DialogTitle>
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
  const tooMany = !isWhatsApp && preview !== undefined && preview.uses > preview.left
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
                  ? isWhatsApp
                    ? "Opens the chat on your phone or computer. You press send."
                    : "Sent in your name."
                  : `${preview.people} ${preview.people === 1 ? "person gets" : "people get"} it, each with their own name.${isWhatsApp ? " You open the chats one after another." : ""}`}
        </DialogDescription>
      </DialogHeader>

      {ways.length > 1 && (
        <Field>
          <FieldLabel htmlFor="sms-channel">Send by</FieldLabel>
          <NativeSelect
            id="sms-channel"
            value={channel}
            disabled={pending}
            onChange={(e) => change(() => setChannel(e.target.value as MessageChannel))}
          >
            {ways.map((way) => (
              <option key={way} value={way}>
                {CHANNELS[way]}
              </option>
            ))}
          </NativeSelect>
        </Field>
      )}
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <Field>
          <FieldLabel htmlFor="sms-template">Message</FieldLabel>
          <NativeSelect
            id="sms-template"
            value={templateKey}
            disabled={pending}
            onChange={(e) => change(() => setTemplateKey(e.target.value))}
          >
            <option value="">{isGuests ? "Invitation or next reminder" : "Choose…"}</option>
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
          <div className="grid gap-2 rounded-lg bg-muted p-3 text-sm wrap-anywhere">
            {preview.subject && <p className="font-medium">{preview.subject}</p>}
            <p className="whitespace-pre-line">{preview.sample}</p>
          </div>
          {preview.askedLately && <p className="text-sm text-muted-foreground">They got this less than a week ago.</p>}
          {isGuests && !preview.linksWork && (
            <p className="text-sm text-muted-foreground">
              Guests can&apos;t open pledge links until myknot is online. Until then the text has your phone number.
            </p>
          )}
          {!isWhatsApp && (
            <p className="text-sm text-muted-foreground">
              Uses {counted(preview.uses, channel)}. The event has {preview.left} left.
            </p>
          )}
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

      {!person && !ids && isGuests && !templateKey && preview?.canSetFollowUps && (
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
      {tooMany && <FieldError>The event doesn&apos;t have enough {channel === "EMAIL" ? "emails" : "SMS"} left.</FieldError>}
      <DialogFooter>
        <Button variant="outline" disabled={pending} onClick={onDone}>
          {canSend ? "Cancel" : "Close"}
        </Button>
        {canSend && preview && isWhatsApp && preview.chat && person && (
          <ChatLink
            slug={slug}
            id={person.id}
            href={preview.chat.href}
            asked={asked}
            onOpened={() => {
              onSent()
              setOpened(true)
            }}
            onError={setError}
          />
        )}
        {canSend && preview && isWhatsApp && !person && (
          <Button onClick={() => setWalk(preview.ids)}>Start with {preview.people}</Button>
        )}
        {canSend && preview && !isWhatsApp && (
          <Button
            disabled={pending || tooMany}
            onClick={() =>
              startTransition(async () => {
                const done = await sendMessages(slug, { ...asked, contributorId, contributorIds, channel })
                if ("error" in done) return setError(done.error)
                onSent()
                setQueued(done.queued)
              })
            }
          >
            {pending ? "Sending…" : person ? (channel === "EMAIL" ? "Send email" : "Send SMS") : `Send to ${preview.people}`}
          </Button>
        )}
      </DialogFooter>
    </>
  )
}

/** Opens the chat with the text written in it, and keeps that it was opened. */
function ChatLink({
  slug,
  id,
  href,
  asked,
  onOpened,
  onError,
}: {
  slug: string
  id: string
  href: string
  asked: Asked
  onOpened: () => void
  onError: (error: string) => void
}) {
  const [pending, startTransition] = useTransition()
  return (
    // A real link, as browsers block windows that open after waiting for the server.
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      aria-disabled={pending}
      className={buttonVariants({ className: pending ? "pointer-events-none opacity-50" : undefined })}
      onClick={(event) => {
        if (pending) return event.preventDefault()
        startTransition(async () => {
          try {
            const done = await openedWhatsApp(slug, { ...asked, contributorId: id })
            if ("error" in done) onError(done.error)
            else onOpened()
          } catch {
            onError("This wasn't kept. Check your connection and try again.")
          }
        })
      }}
    >
      <MessageCircle />
      Open WhatsApp
    </a>
  )
}

/** One chat after another. Each person is read again when it is their turn, and left out if they pledged meanwhile. */
function WhatsAppWalk({
  slug,
  ids,
  asked: { templateKey, language },
  onSent,
  onDone,
}: {
  slug: string
  ids: string[]
  asked: Asked
  onSent: () => void
  onDone: () => void
}) {
  const [at, setAt] = useState(0)
  const [opened, setOpened] = useState(0)
  const [turn, setTurn] = useState<{ id: string; name: string; href: string; text: string }>()
  const [error, setError] = useState<string>()
  const id = ids[at]

  useEffect(() => {
    if (!id) return
    let current = true
    previewSms(slug, { templateKey, language, contributorId: id, channel: "WHATSAPP" }).then(
      ({ chat, sample }) => {
        if (!current) return
        if (chat && sample) setTurn({ id, ...chat, text: sample })
        else setAt(at + 1)
      },
      () => current && setError(FAILED),
    )
    return () => {
      current = false
    }
  }, [slug, templateKey, language, id, at])

  const next = () => {
    setError(undefined)
    setAt(at + 1)
  }

  if (!id) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>{opened === 1 ? "You opened 1 chat" : `You opened ${opened} chats`}</DialogTitle>
          <DialogDescription>
            {opened < ids.length && `${ids.length - opened} left out. `}
            Guests who pledge move to Contributors.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button onClick={onDone}>Done</Button>
        </DialogFooter>
      </>
    )
  }

  const shown = turn?.id === id ? turn : undefined
  return (
    <>
      <DialogHeader>
        <DialogTitle className="wrap-anywhere">{shown?.name ?? "Loading…"}</DialogTitle>
        <DialogDescription aria-live="polite">
          {at + 1} of {ids.length}. Press send in WhatsApp, then come back here.
        </DialogDescription>
      </DialogHeader>
      {shown && <p className="rounded-lg bg-muted p-3 text-sm wrap-anywhere whitespace-pre-line">{shown.text}</p>}
      {error && <FieldError>{error}</FieldError>}
      <DialogFooter>
        <Button variant="ghost" onClick={onDone}>
          Stop
        </Button>
        <Button variant="outline" onClick={next}>
          Skip
        </Button>
        {shown && (
          <ChatLink
            key={id}
            slug={slug}
            id={id}
            href={shown.href}
            asked={{ templateKey, language }}
            onOpened={() => {
              onSent()
              setOpened(opened + 1)
              next()
            }}
            onError={setError}
          />
        )}
      </DialogFooter>
    </>
  )
}
