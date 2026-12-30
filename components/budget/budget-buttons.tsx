"use client"

import { useState, type ReactNode } from "react"
import { Plus } from "lucide-react"
import { createBudgetItem } from "@/app/actions/budget"
import { ExpenseForm, type ItemChoice } from "@/components/budget/expense-form"
import { ItemForm } from "@/components/budget/item-form"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog"

/** A button with a dialog, whose content starts fresh every time it opens. */
function FormButton({
  label,
  variant,
  children,
}: {
  label: ReactNode
  variant?: "outline"
  children: (close: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [formKey, setFormKey] = useState(0)

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) setFormKey((k) => k + 1)
      }}
    >
      <DialogTrigger render={<Button variant={variant} />}>
        <Plus />
        {label}
      </DialogTrigger>
      <DialogContent key={formKey} className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        {children(() => setOpen(false))}
      </DialogContent>
    </Dialog>
  )
}

export function AddItemButton({ slug, variant }: { slug: string; variant?: "outline" }) {
  return (
    <FormButton label="Add item" variant={variant}>
      {(close) => (
        <ItemForm title="Add a budget item" submitText="Add item" save={createBudgetItem.bind(null, slug)} onSaved={close} />
      )}
    </FormButton>
  )
}

export function RecordSpendingButton({ slug, items }: { slug: string; items: ItemChoice[] }) {
  return (
    <FormButton label="Record spending">{(close) => <ExpenseForm slug={slug} items={items} onSaved={close} />}</FormButton>
  )
}
