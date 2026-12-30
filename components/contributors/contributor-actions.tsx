"use client"

import { useState, useTransition } from "react"
import { ArrowRightLeft, Bell, BellOff, HandCoins, HandHeart, MessageSquareText, MoreHorizontal, Pencil, Trash2 } from "lucide-react"
import { deleteContributor, updateContributor } from "@/app/actions/contributors"
import { setNoReminders } from "@/app/actions/messages"
import { MoveContributorForm } from "@/components/contributors/move-contributor-form"
import { ContributorForm } from "@/components/contributors/contributor-form"
import { SmsDialog } from "@/components/messages/sms-dialog"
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
import type { PeopleList } from "@/lib/contributor-access"
import { amountInputValue, formatAmount } from "@/lib/money"

type Contributor = {
  id: string
  name: string
  phone: string | null
  pledgeAmount: number
  collectorId: string | null
  language: "SW" | "EN" | null
  /** Null for those who may not see what they paid. */
  money: { standing: string; paid: number; owed: number } | null
}

/** The menu at the end of a contributor's or guest's row: add a guest's pledge, record a payment, edit, move to another member, or delete after confirming. */
export function ContributorActions({
  slug,
  list,
  contributor,
  may,
  collectors,
  sms,
}: {
  slug: string
  /** The page they are on. */
  list: PeopleList
  contributor: Contributor
  /** What the member may do with this person. */
  may: { edit: boolean; delete: boolean; record: boolean }
  /** The members this person can move to. Left out for those who may not move people. */
  collectors?: { userId: string; name: string }[]
  /** Left out unless the member may send this person an SMS. */
  sms?: { noReminders: boolean }
}) {
  const isGuest = list === "guests"
  const { money } = contributor
  // Nobody records a payment without seeing what was paid before.
  const payer = may.record && money ? { ...contributor, standing: money.standing, owed: money.owed } : null
  const [pledging, setPledging] = useState(false)
  const [recording, setRecording] = useState(false)
  const [moving, setMoving] = useState(false)
  const [texting, setTexting] = useState(false)
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  // A fresh form (and action state) every time the dialog opens.
  const [formKey, setFormKey] = useState(0)
  const [deleteError, setDeleteError] = useState<string>()
  const [pending, startTransition] = useTransition()

  if (!may.edit && !may.delete && !payer && !collectors && !sms) return null
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${contributor.name}`} />}
        >
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto">
          {isGuest && may.edit && (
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
          {sms && !sms.noReminders && (
            <DropdownMenuItem onClick={() => setTexting(true)}>
              <MessageSquareText />
              Send SMS
            </DropdownMenuItem>
          )}
          {payer && (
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
          {may.edit && (
            <DropdownMenuItem
              onClick={() => {
                setFormKey((k) => k + 1)
                setEditing(true)
              }}
            >
              <Pencil />
              Edit
            </DropdownMenuItem>
          )}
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
          {sms && (
            <DropdownMenuItem
              disabled={pending}
              onClick={() => startTransition(() => setNoReminders(slug, contributor.id, !sms.noReminders))}
            >
              {sms.noReminders ? <Bell /> : <BellOff />}
              {sms.noReminders ? "Allow messages" : "Don't message"}
            </DropdownMenuItem>
          )}
          {may.delete && (
            <DropdownMenuItem
              variant="destructive"
              onClick={() => {
                setDeleteError(undefined)
                setDeleting(true)
              }}
            >
              <Trash2 />
              Delete
            </DropdownMenuItem>
          )}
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

      {sms && <SmsDialog slug={slug} list={list} person={contributor} open={texting} onOpenChange={setTexting} />}

      {payer && (
        <Dialog open={recording} onOpenChange={setRecording}>
          <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
            <RecordPaymentSteps
              key={formKey}
              slug={slug}
              person={payer}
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
            title={isGuest ? "Edit guest" : "Edit contributor"}
            pledgeNote={
              isGuest
                ? "Leave empty if they haven't promised an amount yet."
                : contributor.pledgeAmount > 0 && money?.paid === 0
                  ? "If you empty this, they go back to Guests."
                  : undefined
            }
            description="Changes show for everyone who can see this person."
            submitText="Save changes"
            pendingText="Saving…"
            save={updateContributor.bind(null, slug, contributor.id)}
            initial={{
              name: contributor.name,
              phone: contributor.phone ?? "",
              pledge: amountInputValue(contributor.pledgeAmount),
              language: contributor.language,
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
