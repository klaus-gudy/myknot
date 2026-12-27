"use client"

import { useState, useTransition } from "react"
import { Check, Copy, Link2, MessageCircle } from "lucide-react"
import { createPledgeLink, turnOffPledgeLink } from "@/app/actions/pledges"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"

type Props = { slug: string; eventName: string; code: string | null }

/** The signed-in member's own pledge link: make, share, replace or turn off. */
export function MyLinkDialog({ slug, eventName, code }: Props) {
  const [open, setOpen] = useState(false)
  const [asking, setAsking] = useState<"replace" | "off" | null>(null)
  const [pending, startTransition] = useTransition()

  const run = (action: (slug: string) => Promise<void>) =>
    startTransition(async () => {
      await action(slug)
      setAsking(null)
    })

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) setAsking(null)
      }}
    >
      <DialogTrigger render={<Button variant="outline" />}>
        <Link2 />
        My link
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        {!code ? (
          <>
            <DialogHeader>
              <DialogTitle>Let your people pledge themselves</DialogTitle>
              <DialogDescription>
                Make your own link and send it to them. They type their name, phone and amount, without an account. You
                accept each pledge before it counts.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button disabled={pending} onClick={() => run(createPledgeLink)}>
                {pending ? "Making…" : "Make my link"}
              </Button>
            </DialogFooter>
          </>
        ) : asking ? (
          <>
            <DialogHeader>
              <DialogTitle>{asking === "replace" ? "Replace your link?" : "Turn off your link?"}</DialogTitle>
              <DialogDescription>
                The link you already sent will stop working
                {asking === "replace" ? ", and you'll get a new one to send" : ""}. Pledges already waiting stay.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" disabled={pending} onClick={() => setAsking(null)}>
                Cancel
              </Button>
              <Button
                variant={asking === "replace" ? "default" : "destructive"}
                disabled={pending}
                onClick={() => run(asking === "replace" ? createPledgeLink : turnOffPledgeLink)}
              >
                {asking === "replace" ? "Replace link" : "Turn off link"}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <ShareLink key={code} eventName={eventName} code={code} onAsk={setAsking} />
        )}
      </DialogContent>
    </Dialog>
  )
}

function ShareLink({
  eventName,
  code,
  onAsk,
}: {
  eventName: string
  code: string
  onAsk: (what: "replace" | "off") => void
}) {
  const [copied, setCopied] = useState(false)
  // Only shown after a click, so this never runs on the server.
  const link = `${window.location.origin}/p/${code}`
  const message = `Would you like to support "${eventName}"? Send me your pledge here: ${link}`

  async function copy() {
    await navigator.clipboard.writeText(link)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>My link</DialogTitle>
        <DialogDescription>
          Send it to your own people. What they pledge waits here until you accept it.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-3">
        <div className="flex gap-2">
          <Input readOnly value={link} aria-label="My pledge link" onFocus={(e) => e.currentTarget.select()} />
          <Button type="button" variant="outline" size="icon" onClick={copy} aria-label="Copy link">
            {copied ? <Check /> : <Copy />}
          </Button>
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={() => onAsk("replace")}>
            Replace link
          </Button>
          <Button variant="ghost" size="sm" onClick={() => onAsk("off")}>
            Turn off
          </Button>
        </div>
      </div>
      <DialogFooter>
        <a
          href={`https://wa.me/?text=${encodeURIComponent(message)}`}
          target="_blank"
          rel="noreferrer"
          className={buttonVariants()}
        >
          <MessageCircle />
          Send on WhatsApp
        </a>
      </DialogFooter>
    </>
  )
}
