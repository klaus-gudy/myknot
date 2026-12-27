"use client"

import { useEffect, useState } from "react"
import { Search } from "lucide-react"
import { searchPayers, type FoundPayers, type Payer } from "@/app/actions/payments"
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { FieldError } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { formatAmount } from "@/lib/money"

const TYPING_PAUSE_MS = 300

/** Finds and chooses whom a payment came from, shown inside a dialog. */
export function PersonPicker({ slug, onChoose }: { slug: string; onChoose: (person: Payer) => void }) {
  const [text, setText] = useState("")
  // With the search it answers, which may be behind what is typed.
  const [answer, setAnswer] = useState<FoundPayers & { search: string }>()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    // Set when something else was typed, so a late answer can't replace a newer one.
    let outdated = false
    const timer = setTimeout(
      async () => {
        const next = await searchPayers(slug, text).catch(() => null)
        if (outdated) return
        setFailed(next === null)
        if (next) setAnswer({ ...next, search: text })
      },
      text ? TYPING_PAUSE_MS : 0
    )
    return () => {
      outdated = true
      clearTimeout(timer)
    }
  }, [slug, text])
  // Never say that nobody matches while the answer is still on its way.
  const found = answer?.search === text ? answer : undefined

  return (
    <>
      <DialogHeader>
        <DialogTitle>Record a payment</DialogTitle>
        <DialogDescription>Who did the money come from?</DialogDescription>
      </DialogHeader>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          aria-label="Search name or phone"
          placeholder="Search name or phone"
          className="pl-8"
          autoComplete="off"
          autoFocus
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </div>
      {failed && <FieldError>The search didn&apos;t work. Check your connection and try again.</FieldError>}
      <div aria-live="polite" className="text-sm text-muted-foreground empty:hidden">
        {!found
          ? !failed && "Searching…"
          : found.matches === 0
            ? text.trim()
              ? "No contributor matches. Add them on Contributors first."
              : "There are no contributors yet. Add them on Contributors first."
            : found.matches > found.people.length &&
              `Showing ${found.people.length} of ${found.matches}. Type a name or phone to find someone.`}
      </div>
      {found && found.people.length > 0 && (
        <ul className="max-h-[45dvh] divide-y overflow-y-auto rounded-lg border">
          {found.people.map((person) => (
            <li key={person.id}>
              <button
                type="button"
                className="w-full px-3 py-2 text-left outline-none hover:bg-muted focus-visible:bg-muted"
                onClick={() => onChoose(person)}
              >
                <PayerDetails person={person} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

/** Enough to tell apart two people with the same name. */
export function PayerDetails({ person }: { person: Payer }) {
  return (
    <>
      <span className="block font-medium wrap-anywhere">{person.name}</span>
      <span className="block text-muted-foreground tabular-nums">{person.phone ?? "No phone number"}</span>
      <span className="block text-muted-foreground tabular-nums">
        {person.standing}
        {person.owed > 0 && ` · ${formatAmount(person.owed)} owed`}
      </span>
    </>
  )
}
