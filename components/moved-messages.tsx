"use client"

import { Toast } from "@base-ui/react/toast"
import { X } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { PeopleList } from "@/lib/contributor-access"

const messages = Toast.createToastManager()

/** Says that a change put someone on the other page, as they are gone from the list in front of you. */
export function tellMoved(name: string, movedTo: PeopleList | undefined) {
  if (!movedTo) return
  messages.add({ title: `${name} is now on ${movedTo === "contributors" ? "Contributors" : "Guests"}.` })
}

/** Where those messages show. Once per page, outside what a change redraws. */
export function MovedMessages() {
  return (
    <Toast.Provider toastManager={messages} timeout={6000} limit={1}>
      <Toast.Portal>
        <Toast.Viewport className="fixed inset-x-4 bottom-4 z-50 sm:right-4 sm:left-auto sm:w-80">
          <Messages />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  )
}

function Messages() {
  const { toasts } = Toast.useToastManager()
  return toasts.map((toast) => (
    <Toast.Root
      key={toast.id}
      toast={toast}
      className="mt-2 flex items-center justify-between gap-2 rounded-lg border bg-popover py-2 pr-2 pl-4 text-sm text-popover-foreground shadow-lg transition-opacity data-ending-style:opacity-0 data-limited:hidden data-starting-style:opacity-0"
    >
      <Toast.Title className="min-w-0 font-medium wrap-anywhere" />
      <Toast.Close render={<Button variant="ghost" size="icon-sm" aria-label="Close" />}>
        <X />
      </Toast.Close>
    </Toast.Root>
  ))
}
