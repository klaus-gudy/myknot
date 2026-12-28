"use client"

import { Badge } from "@/components/ui/badge"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"

/** Marks a voided payment without making its row taller. Pressing it shows who voided it, when and why. */
export function VoidedBadge({ amount, by, time, reason }: { amount: string; by: string; time: string; reason: string }) {
  return (
    <Dialog>
      <DialogTrigger
        render={
          <Badge
            variant="secondary"
            render={<button type="button" />}
            className="cursor-pointer align-middle hover:bg-secondary/80"
            aria-label={`Voided: see why ${amount} was voided`}
          />
        }
      >
        Voided
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Voided payment</DialogTitle>
          <DialogDescription className="wrap-anywhere">
            {amount}, voided by {by}, {time}. It doesn&apos;t count.
          </DialogDescription>
        </DialogHeader>
        <div className="wrap-anywhere">
          <p className="text-muted-foreground">Reason</p>
          <p>{reason}</p>
        </div>
      </DialogContent>
    </Dialog>
  )
}
