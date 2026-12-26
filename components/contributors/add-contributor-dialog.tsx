"use client"

import { useState } from "react"
import { Plus } from "lucide-react"
import { createContributor } from "@/app/actions/contributors"
import { ContributorForm } from "@/components/contributors/contributor-form"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog"

export function AddContributorDialog({ slug }: { slug: string }) {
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
        Add contributor
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <ContributorForm
          key={formKey}
          title="Add a contributor"
          description="They don't need a myknot account."
          submitText="Add contributor"
          pendingText="Adding…"
          save={createContributor.bind(null, slug)}
          onSaved={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  )
}
