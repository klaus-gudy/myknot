"use client"

import { useEffect, useState, useTransition } from "react"
import { MessageSquareText } from "lucide-react"
import { previewSms, sendSms, setFollowUps } from "@/app/actions/messages"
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
import { FieldError } from "@/components/ui/field"
import { Label } from "@/components/ui/label"

type Preview = Awaited<ReturnType<typeof previewSms>>
type Guest = { id: string; name: string }

const LANGUAGES = [
  ["SW", "Kiswahili"],
  ["EN", "English"],
] as const

/** Sends an SMS reminder to every guest of the member who is due. */
export function SendSmsButton({ slug }: { slug: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <MessageSquareText />
        Send SMS
      </Button>
      <SmsDialog slug={slug} open={open} onOpenChange={setOpen} />
    </>
  )
}

/** Shows the text and what it uses before anything is sent. Without a guest it is for everyone who is due. */
export function SmsDialog({
  slug,
  guest,
  open,
  onOpenChange,
}: {
  slug: string
  guest?: Guest
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Only there while open, so what it shows is always read again. */}
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <SmsSteps slug={slug} guest={guest} onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function SmsSteps({ slug, guest, onDone }: { slug: string; guest?: Guest; onDone: () => void }) {
  const [preview, setPreview] = useState<Preview>()
  const [language, setLanguage] = useState<"SW" | "EN">("SW")
  const [queued, setQueued] = useState<number>()
  const [error, setError] = useState<string>()
  const [pending, startTransition] = useTransition()
  const guestId = guest?.id

  useEffect(() => {
    let current = true
    previewSms(slug, guestId).then(
      (found) => current && (found ? setPreview(found) : setError("You can't send SMS for this event any more.")),
      () => current && setError("This didn't load. Close it and try again."),
    )
    return () => {
      current = false
    }
  }, [slug, guestId])

  const title = guest ? `Send an SMS to ${guest.name}` : "Send SMS to your guests"

  if (queued !== undefined) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>{queued === 1 ? "1 SMS is on its way" : `${queued} SMS are on their way`}</DialogTitle>
          <DialogDescription>
            They go out between 9:00 and 19:00. Each guest shows here whether it arrived. Anyone who pledges first gets
            none.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button onClick={onDone}>Done</Button>
        </DialogFooter>
      </>
    )
  }

  if (!preview) {
    return (
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        {error ? <FieldError>{error}</FieldError> : <DialogDescription>Loading…</DialogDescription>}
      </DialogHeader>
    )
  }

  const { sample, parts } = preview[language]
  const skipped = Object.entries(preview.skipped).filter(([, count]) => count > 0)
  const tooMany = parts > preview.left

  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          {preview.guests === 0
            ? guest
              ? `Not now: they are ${skipped[0]?.[0] ?? "no longer one of your guests"}.`
              : "Nobody is due for an SMS right now."
            : guest
              ? "Sent in your name."
              : `${preview.guests} ${preview.guests === 1 ? "guest is" : "guests are"} due. Each gets it with their own name.`}
        </DialogDescription>
      </DialogHeader>

      {sample && (
        <div className="grid gap-3">
          <div className="flex gap-2" role="group" aria-label="Language">
            {LANGUAGES.map(([code, name]) => (
              <Button
                key={code}
                size="sm"
                variant={language === code ? "secondary" : "ghost"}
                aria-pressed={language === code}
                onClick={() => setLanguage(code)}
              >
                {name}
              </Button>
            ))}
          </div>
          <p className="rounded-lg bg-muted p-3 text-sm wrap-anywhere">{sample}</p>
          {preview.askedLately && (
            <p className="text-sm text-muted-foreground">They were asked less than a week ago.</p>
          )}
          {preview.withoutLink && (
            <p className="text-sm text-muted-foreground">It has your phone number, as there is no pledge link guests can open.</p>
          )}
          <p className="text-sm text-muted-foreground">
            Uses {parts} SMS. The event has {preview.left} left.
          </p>
        </div>
      )}

      {!guest && skipped.length > 0 && (
        <ul className="text-sm text-muted-foreground">
          {skipped.map(([why, count]) => (
            <li key={why}>
              {count} {why}
            </li>
          ))}
        </ul>
      )}

      {!guest && preview.canSetFollowUps && (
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
          {sample ? "Cancel" : "Close"}
        </Button>
        {sample && (
          <Button
            disabled={pending || tooMany}
            onClick={() =>
              startTransition(async () => {
                const done = await sendSms(slug, language, guestId)
                if ("error" in done) setError(done.error)
                else setQueued(done.queued)
              })
            }
          >
            {pending ? "Sending…" : guest ? "Send SMS" : `Send to ${preview.guests}`}
          </Button>
        )}
      </DialogFooter>
    </>
  )
}
