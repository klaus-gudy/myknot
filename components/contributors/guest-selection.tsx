"use client"

import { createContext, use, useState, type ReactNode } from "react"
import { Send } from "lucide-react"
import { MessageDialog } from "@/components/messages/message-dialog"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import type { MessageChannel } from "@/lib/generated/prisma/client"

type Selection = { chosen: ReadonlySet<string>; choose: (ids: string[], on: boolean) => void; clear: () => void }
const Selected = createContext<Selection | null>(null)

function useSelection() {
  const selection = use(Selected)
  if (!selection) throw new Error("Only for use inside GuestSelection")
  return selection
}

/** Remembers which guests are ticked. It is in the layout, as a page is made anew for each search and page number. */
export function GuestSelection({ children }: { children: ReactNode }) {
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set())
  const choose = (ids: string[], on: boolean) =>
    setChosen((before) => {
      const next = new Set(before)
      for (const id of ids) {
        if (on) next.add(id)
        else next.delete(id)
      }
      return next
    })
  return <Selected value={{ chosen, choose, clear: () => setChosen(new Set()) }}>{children}</Selected>
}

export function GuestCheckbox({ id, name }: { id: string; name: string }) {
  const { chosen, choose } = useSelection()
  return <Checkbox aria-label={`Choose ${name}`} checked={chosen.has(id)} onCheckedChange={(on) => choose([id], on)} />
}

/** Ticks all of the member's own guests on this page of the list. */
export function PageOfGuestsCheckbox({ ids }: { ids: string[] }) {
  const { chosen, choose } = useSelection()
  return (
    <Checkbox
      aria-label="Choose all your guests on this page"
      checked={ids.every((id) => chosen.has(id))}
      onCheckedChange={(on) => choose(ids, on)}
    />
  )
}

/** What can be done with the ticked guests. Shows once there are any, and stays in sight. */
export function ChosenGuestsBar({ slug, ways }: { slug: string; ways: MessageChannel[] }) {
  const { chosen, clear } = useSelection()
  const [open, setOpen] = useState(false)
  if (chosen.size === 0) return null
  return (
    <div
      role="region"
      aria-label="Chosen guests"
      className="sticky bottom-4 z-10 mx-auto flex w-full max-w-md items-center justify-between gap-2 rounded-xl border bg-popover p-2 pl-4 text-sm shadow-lg"
    >
      <span aria-live="polite" className="tabular-nums">
        {chosen.size} chosen
      </span>
      <span className="flex gap-2">
        <Button variant="ghost" onClick={clear}>
          Clear
        </Button>
        <Button onClick={() => setOpen(true)}>
          <Send />
          Invite to pledge
        </Button>
      </span>
      <MessageDialog
        slug={slug}
        list="guests"
        ways={ways}
        ids={[...chosen]}
        open={open}
        onOpenChange={setOpen}
        onFinished={clear}
      />
    </div>
  )
}
