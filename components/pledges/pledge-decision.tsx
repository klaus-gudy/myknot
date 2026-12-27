"use client"

import { useState, useTransition } from "react"
import { acceptPledge, declinePledge } from "@/app/actions/pledges"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { FieldError } from "@/components/ui/field"

/** Accept, or decline after confirming. */
export function PledgeDecision({
  slug,
  pledge,
  existing,
  canAccept,
}: {
  slug: string
  /** `amount` is ready to show. */
  pledge: { id: string; name: string; amount: string }
  /** The pledge they have on the list now, or null if they aren't on it. */
  existing: number | null
  canAccept: boolean
}) {
  const [declining, setDeclining] = useState(false)
  const [error, setError] = useState<string>()
  const [pending, startTransition] = useTransition()

  const run = (decide: () => Promise<{ error: string } | undefined>) =>
    startTransition(async () => {
      const refused = await decide()
      setError(refused?.error)
      setDeclining(false)
    })

  return (
    <div className="grid gap-1">
      <div className="flex gap-2 sm:justify-end">
        {canAccept && (
          <Button
            size="sm"
            disabled={pending}
            aria-label={`Accept ${pledge.name}'s pledge`}
            onClick={() => run(() => acceptPledge(slug, pledge.id, existing))}
          >
            {existing === null ? "Accept" : "Accept change"}
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          aria-label={`Decline ${pledge.name}'s pledge`}
          onClick={() => setDeclining(true)}
        >
          Decline
        </Button>
      </div>
      {error && <FieldError className="whitespace-normal">{error}</FieldError>}

      <Dialog open={declining} onOpenChange={setDeclining}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Decline {pledge.name}&apos;s pledge?</DialogTitle>
            <DialogDescription>
              Their {pledge.amount} won&apos;t be added. They aren&apos;t told. This can&apos;t be undone, but they can
              send it again.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={pending} onClick={() => setDeclining(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() => run(() => declinePledge(slug, pledge.id))}
            >
              {pending ? "Declining…" : "Decline"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
