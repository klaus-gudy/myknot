"use client"

import { useState, useTransition } from "react"
import { ArrowRightLeft, HandCoins, HandHeart, MoreHorizontal, Pencil, Trash2 } from "lucide-react"
import { deleteContributor, updateContributor } from "@/app/actions/contributors"
import { MoveContributorForm } from "@/components/contributors/move-contributor-form"
import { ContributorForm } from "@/components/contributors/contributor-form"
import { RecordPaymentSteps } from "@/components/payments/record-payment-dialog"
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { listOf } from "@/lib/contributor-access"
import { amountInputValue, formatAmount } from "@/lib/money"

type Contributor = {
  id: string
  name: string
  phone: string | null
  pledgeAmount: number
  collectorId: string | null
  standing: string
  paid: number
  owed: number
}

/** The menu at the end of a contributor's or lead's row: add a lead's pledge, record a payment, edit, move to another member, or delete after confirming. */
export function ContributorActions({
  slug,
  contributor,
  collectors,
  canRecord,
}: {
  slug: string
  contributor: Contributor
  /** The members this person can move to. Left out for those who may not move people. */
  collectors?: { userId: string; name: string }[]
  canRecord: boolean
}) {
  const isLead = listOf(contributor) === "leads"
  const [pledging, setPledging] = useState(false)
  const [recording, setRecording] = useState(false)
  const [moving, setMoving] = useState(false)
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  // A fresh form (and action state) every time the dialog opens.
  const [formKey, setFormKey] = useState(0)
  const [deleteError, setDeleteError] = useState<string>()
  const [pending, startTransition] = useTransition()

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${contributor.name}`} />}
        >
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto">
          {isLead && (
            <DropdownMenuItem
              onClick={() => {
                setFormKey((k) => k + 1)
                setPledging(true)
              }}
            >
              <HandHeart />
              Add pledge
            </DropdownMenuItem>
          )}
          {canRecord && (
            <DropdownMenuItem
              onClick={() => {
                setFormKey((k) => k + 1)
                setRecording(true)
              }}
            >
              <HandCoins />
              Record payment
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            onClick={() => {
              setFormKey((k) => k + 1)
              setEditing(true)
            }}
          >
            <Pencil />
            Edit
          </DropdownMenuItem>
          {collectors && (
            <DropdownMenuItem
              onClick={() => {
                setFormKey((k) => k + 1)
                setMoving(true)
              }}
            >
              <ArrowRightLeft />
              Move
            </DropdownMenuItem>
          )}
          <DropdownMenuItem variant="destructive" onClick={() => {
              setDeleteError(undefined)
              setDeleting(true)
            }}>
            <Trash2 />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={pledging} onOpenChange={setPledging}>
        <DialogContent className="sm:max-w-md">
          <ContributorForm
            key={formKey}
            fields="pledge"
            title={`Add a pledge for ${contributor.name}`}
            description="They move to Contributors."
            submitText="Add pledge"
            pendingText="Saving…"
            save={updateContributor.bind(null, slug, contributor.id)}
            initial={{ name: contributor.name, phone: contributor.phone ?? "", pledge: "" }}
            onSaved={() => setPledging(false)}
          />
        </DialogContent>
      </Dialog>

      {canRecord && (
        <Dialog open={recording} onOpenChange={setRecording}>
          <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
            <RecordPaymentSteps
              key={formKey}
              slug={slug}
              person={contributor}
              onSaved={() => setRecording(false)}
            />
          </DialogContent>
        </Dialog>
      )}

      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent className="sm:max-w-md">
          <ContributorForm
            key={formKey}
            fields="all"
            title={isLead ? "Edit lead" : "Edit contributor"}
            pledgeNote={
              isLead
                ? "Leave empty if they haven't promised an amount yet."
                : contributor.pledgeAmount > 0 && contributor.paid === 0
                  ? "If you empty this, they go back to Leads."
                  : undefined
            }
            description="Changes show for everyone who can see contributions."
            submitText="Save changes"
            pendingText="Saving…"
            save={updateContributor.bind(null, slug, contributor.id)}
            initial={{
              name: contributor.name,
              phone: contributor.phone ?? "",
              pledge: amountInputValue(contributor.pledgeAmount),
            }}
            onSaved={() => setEditing(false)}
          />
        </DialogContent>
      </Dialog>

      {collectors && (
        <Dialog open={moving} onOpenChange={setMoving}>
          <DialogContent className="sm:max-w-md">
            <MoveContributorForm
              key={formKey}
              slug={slug}
              contributor={contributor}
              collectors={collectors}
              onDone={() => setMoving(false)}
            />
          </DialogContent>
        </Dialog>
      )}

      <Dialog open={deleting} onOpenChange={setDeleting}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete {contributor.name}?</DialogTitle>
            <DialogDescription>
              {contributor.pledgeAmount > 0
                ? `Their pledge of ${formatAmount(contributor.pledgeAmount)} will be taken off the total. `
                : ""}
              This can&apos;t be undone.
            </DialogDescription>
          </DialogHeader>
          {deleteError && <FieldError>{deleteError}</FieldError>}
          <DialogFooter>
            <Button variant="outline" disabled={pending} onClick={() => setDeleting(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={pending || deleteError !== undefined}
              onClick={() =>
                startTransition(async () => {
                  const refused = await deleteContributor(slug, contributor.id)
                  if (refused) setDeleteError(refused.error)
                  else setDeleting(false)
                })
              }
            >
              {pending ? "Deleting…" : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
