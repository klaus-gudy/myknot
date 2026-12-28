"use client"

import { useState, useTransition } from "react"
import { BookUser, Plus, Upload, UserPlus } from "lucide-react"
import { previewImport } from "@/app/actions/contributor-import"
import { createContributor } from "@/app/actions/contributors"
import { ContributorForm } from "@/components/contributors/contributor-form"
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

/** One button for every way of adding people: one by one, from the phone's contacts, or a whole list. */
export function AddContributorsMenu({ slug }: { slug: string }) {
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
            Add<span className="max-sm:sr-only"> contributor</span>
          </span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto">
          <DropdownMenuItem
            onClick={() => {
              setFormKey((k) => k + 1)
              setAdding(true)
            }}
          >
            <UserPlus />
            Add one person
          </DropdownMenuItem>
          {canPickContacts() && (
            <DropdownMenuItem onClick={chooseContacts}>
              <BookUser />
              Choose from contacts
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={() => openImport()}>
            <Upload />
            Import a list
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="sm:max-w-md">
          <ContributorForm
            key={formKey}
            title="Add a contributor"
            description="They don't need a myknot account."
            submitText="Add contributor"
            pendingText="Adding…"
            save={createContributor.bind(null, slug)}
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
