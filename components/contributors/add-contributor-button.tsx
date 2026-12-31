"use client"

import { useState } from "react"
import { Plus } from "lucide-react"
import { createContributor } from "@/app/actions/contributors"
import { ContributorForm, type GroupChoice } from "@/components/contributors/contributor-form"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog"

/** Adds one person who has pledged. Everyone else is added on Guests. */
export function AddContributorButton({ slug, groups }: { slug: string; groups: GroupChoice[] }) {
  const [open, setOpen] = useState(false)
  // A fresh form (and action state) every time the dialog opens.
  const [formKey, setFormKey] = useState(0)

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) setFormKey((k) => k + 1)
      }}
    >
      <DialogTrigger render={<Button />}>
        <Plus />
        {/* Beside the title on phones, so only the first word fits. */}
        <span>
          Add<span className="max-sm:sr-only"> contributor</span>
        </span>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <ContributorForm
          key={formKey}
          fields="pledged"
          groups={groups}
          title="Add a contributor"
          description="Someone who has promised an amount. They don't need a myknot account."
          submitText="Add contributor"
          pendingText="Adding…"
          save={createContributor.bind(null, slug)}
          onSaved={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  )
}
