"use client"

import { useState, useTransition } from "react"
import { BookUser, Plus, Upload, UserPlus } from "lucide-react"
import { previewImport } from "@/app/actions/contributor-import"
import { createGuest } from "@/app/actions/contributors"
import { ContributorForm, type GroupChoice } from "@/components/contributors/contributor-form"
import { ImportSteps, type StartingList } from "@/components/contributors/import-steps"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent } from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { canPickContacts, contactsToList, pickContacts, type PickedContact } from "@/lib/contacts"

/** One button for every way of adding people who haven't pledged yet: one by one, from the phone's contacts, or a whole list. */
export function AddGuestsMenu({
  slug,
  canAdd,
  canImport,
  groups,
}: {
  slug: string
  canAdd: boolean
  canImport: boolean
  groups: GroupChoice[]
}) {
  const [adding, setAdding] = useState(false)
  const [importing, setImporting] = useState(false)
  // A fresh form (and action state) every time a dialog opens.
  const [formKey, setFormKey] = useState(0)
  const [start, setStart] = useState<StartingList>()
  const [checking, startChecking] = useTransition()

  function openImport(list?: StartingList) {
    setStart(list)
    setFormKey((k) => k + 1)
    setImporting(true)
  }

  async function chooseContacts() {
    let contacts: PickedContact[]
    try {
      contacts = await pickContacts()
    } catch {
      return openImport({ text: "", preview: { error: "Your phone didn't open the contacts. Paste a list here instead." } })
    }
    if (contacts.length === 0) return
    const text = contactsToList(contacts)
    startChecking(async () => {
      const preview = await previewImport(slug, text)
      openImport({ text, preview })
    })
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button disabled={checking} />}>
          <Plus />
          {/* Beside the title on phones, so only the first word fits. */}
          <span>
            Add<span className="max-sm:sr-only"> people</span>
          </span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto">
          {canAdd && (
            <DropdownMenuItem
              onClick={() => {
                setFormKey((k) => k + 1)
                setAdding(true)
              }}
            >
              <UserPlus />
              Add one person
            </DropdownMenuItem>
          )}
          {canImport && canPickContacts() && (
            <DropdownMenuItem onClick={chooseContacts}>
              <BookUser />
              Choose from contacts
            </DropdownMenuItem>
          )}
          {canImport && (
            <DropdownMenuItem onClick={() => openImport()}>
              <Upload />
              Import a list
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="sm:max-w-md">
          <ContributorForm
            key={formKey}
            fields="guest"
            groups={groups}
            title="Add a guest"
            description="Someone who hasn't pledged yet. They don't need a myknot account."
            submitText="Add guest"
            pendingText="Adding…"
            save={createGuest.bind(null, slug)}
            onSaved={() => setAdding(false)}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={importing} onOpenChange={setImporting}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
          <ImportSteps key={formKey} slug={slug} start={start} onDone={() => setImporting(false)} />
        </DialogContent>
      </Dialog>
    </>
  )
}
