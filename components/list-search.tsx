"use client"

import { useEffect, useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cleanSearch, listHref } from "@/lib/list-params"

const TYPING_PAUSE_MS = 300

/** Searches the list at `path` as you type, starting again from its first page. */
export function ListSearch({
  path,
  search,
  pageSize,
  label,
}: {
  path: string
  search: string
  pageSize: number
  label: string
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [text, setText] = useState(search)
  const [sent, setSent] = useState(search)
  const input = useRef<HTMLInputElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  // The address changed some other way, such as the back button: follow it.
  if (!pending && search !== sent) {
    setSent(search)
    setText(search)
  }

  function run(typed: string) {
    clearTimeout(timer.current)
    const next = cleanSearch(typed)
    if (next === sent) return
    setSent(next)
    startTransition(() => router.replace(listHref(path, { search: next, page: 1, pageSize }), { scroll: false }))
  }

  return (
    <form
      role="search"
      className="relative w-full sm:max-w-xs"
      onSubmit={(event) => {
        event.preventDefault()
        run(text)
      }}
    >
      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        ref={input}
        aria-label={label}
        placeholder={label}
        className="px-8"
        autoComplete="off"
        enterKeyHint="search"
        value={text}
        onChange={(event) => {
          const typed = event.target.value
          setText(typed)
          clearTimeout(timer.current)
          timer.current = setTimeout(() => run(typed), TYPING_PAUSE_MS)
        }}
      />
      {text && (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="Clear search"
          className="absolute top-1/2 right-1 -translate-y-1/2"
          onClick={() => {
            setText("")
            run("")
            input.current?.focus()
          }}
        >
          <X />
        </Button>
      )}
    </form>
  )
}
