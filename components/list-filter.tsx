"use client"

import { useTransition } from "react"
import { useRouter } from "next/navigation"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

/** Narrows a long list. Each choice is an address, so back, refresh and sharing keep it. */
export function ListFilter({
  label,
  value,
  choices,
}: {
  label: string
  /** The choice the page shows now. */
  value: string
  choices: { value: string; label: string; href: string }[]
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  return (
    <Select
      items={choices}
      value={value}
      onValueChange={(next) => {
        const choice = choices.find((c) => c.value === next)
        if (choice) startTransition(() => router.push(choice.href, { scroll: false }))
      }}
    >
      <SelectTrigger aria-label={label} aria-busy={pending} className="min-w-36 flex-1 sm:w-44 sm:flex-none">
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="start">
        {choices.map((choice) => (
          <SelectItem key={choice.value} value={choice.value}>
            {choice.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
