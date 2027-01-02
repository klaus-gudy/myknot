"use client"

import { useTransition } from "react"
import { Printer } from "lucide-react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

/** Prints the page, which every browser can also save as PDF. */
export function PrintButton() {
  return (
    <Button variant="outline" onClick={() => window.print()}>
      <Printer />
      Print or PDF
    </Button>
  )
}

/** Narrows a report to some days. The days are kept in the address, with its other filters. */
export function DateRange({ path, label, from, to }: { path: string; label: string; from?: string; to?: string }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const choose = (name: string, day: string) => {
    const [base, kept] = path.split("?")
    const query = new URLSearchParams(kept)
    if (day) query.set(name, day)
    else query.delete(name)
    startTransition(() => router.push(`${base}?${query}`, { scroll: false }))
  }
  return (
    <fieldset className="flex w-full min-w-0 flex-wrap items-center gap-2 text-sm sm:w-auto sm:flex-nowrap" aria-busy={pending}>
      <legend className="sr-only">{label}</legend>
      <span aria-hidden className="w-full shrink-0 text-muted-foreground sm:w-auto">
        {label}
      </span>
      <Input type="date" className="w-auto min-w-0 flex-1" aria-label={`${label} from`} defaultValue={from} max={to} onChange={(e) => choose("from", e.target.value)} />
      <span aria-hidden>–</span>
      <Input type="date" className="w-auto min-w-0 flex-1" aria-label={`${label} to`} defaultValue={to} min={from} onChange={(e) => choose("to", e.target.value)} />
    </fieldset>
  )
}
