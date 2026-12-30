"use client"

import { useState, useTransition } from "react"
import { MoreHorizontal, Pencil, Receipt, Trash2 } from "lucide-react"
import { deleteBudgetItem, updateBudgetItem } from "@/app/actions/budget"
import { ExpenseForm } from "@/components/budget/expense-form"
import { ItemForm } from "@/components/budget/item-form"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { FieldError } from "@/components/ui/field"
import { amountInputValue } from "@/lib/money"

type Item = { id: string; name: string; planned: number; hasSpending: boolean }

/** The menu at the end of a budget item's row. */
export function ItemActions({ slug, item, may }: { slug: string; item: Item; may: { change: boolean; record: boolean } }) {
  const [open, setOpen] = useState<"record" | "edit" | "delete">()
  // A fresh form (and action state) every time a dialog opens.
  const [formKey, setFormKey] = useState(0)
  const [deleteError, setDeleteError] = useState<string>()
  const [pending, startTransition] = useTransition()

  const show = (dialog: typeof open) => {
    setFormKey((k) => k + 1)
    setDeleteError(undefined)
    setOpen(dialog)
  }
  const close = () => setOpen(undefined)
  const dialog = (name: typeof open) => ({ open: open === name, onOpenChange: (next: boolean) => !next && close() })

  if (!may.change && !may.record) return null
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${item.name}`} />}>
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto">
          {may.record && (
            <DropdownMenuItem onClick={() => show("record")}>
              <Receipt />
              Record spending
            </DropdownMenuItem>
          )}
          {may.change && (
            <DropdownMenuItem onClick={() => show("edit")}>
              <Pencil />
              Edit
            </DropdownMenuItem>
          )}
          {may.change && !item.hasSpending && (
            <DropdownMenuItem variant="destructive" onClick={() => show("delete")}>
              <Trash2 />
              Delete
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog {...dialog("record")}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
          <ExpenseForm key={formKey} slug={slug} items={[item]} onSaved={close} />
        </DialogContent>
      </Dialog>

      <Dialog {...dialog("edit")}>
        <DialogContent className="sm:max-w-md">
          <ItemForm
            key={formKey}
            title="Edit budget item"
            submitText="Save changes"
            initial={{ name: item.name, planned: amountInputValue(item.planned) }}
            save={updateBudgetItem.bind(null, slug, item.id)}
            onSaved={close}
          />
        </DialogContent>
      </Dialog>

      <Dialog {...dialog("delete")}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="wrap-anywhere">Delete {item.name}?</DialogTitle>
            <DialogDescription>It is taken out of the budget. This can&apos;t be undone.</DialogDescription>
          </DialogHeader>
          {deleteError && <FieldError>{deleteError}</FieldError>}
          <DialogFooter>
            <Button variant="outline" disabled={pending} onClick={close}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={pending || deleteError !== undefined}
              onClick={() =>
                startTransition(async () => {
                  const refused = await deleteBudgetItem(slug, item.id)
                  if (refused) setDeleteError(refused.error)
                  else close()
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
