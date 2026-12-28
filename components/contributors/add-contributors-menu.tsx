"use client"

import { useState } from "react"
import { Plus, Upload, UserPlus } from "lucide-react"
import { createContributor } from "@/app/actions/contributors"
import { ContributorForm } from "@/components/contributors/contributor-form"
import { ImportSteps } from "@/components/contributors/import-steps"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent } from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

/** One button for both ways of adding people: one by one, or a whole list. */
export function AddContributorsMenu({ slug }: { slug: string }) {
  const [adding, setAdding] = useState(false)
  const [importing, setImporting] = useState(false)
  // A fresh form (and action state) every time a dialog opens.
  const [formKey, setFormKey] = useState(0)

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button />}>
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
          <DropdownMenuItem
            onClick={() => {
              setFormKey((k) => k + 1)
              setImporting(true)
            }}
          >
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
          <ImportSteps key={formKey} slug={slug} onDone={() => setImporting(false)} />
        </DialogContent>
      </Dialog>
    </>
  )
}
