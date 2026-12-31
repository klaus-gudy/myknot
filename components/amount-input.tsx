"use client"

import type { ChangeEvent, ComponentProps } from "react"
import { Input } from "@/components/ui/input"
import { groupThousands, parseAmount } from "@/lib/money"

/** Puts the commas in, and keeps the cursor after the same digit. */
function addCommas({ currentTarget: input, nativeEvent }: ChangeEvent<HTMLInputElement>) {
  const typed = input.value
  // "50000,50" from elsewhere has cents. Without its comma it would be a hundred times as much, so it stays as it is and is refused.
  if ((nativeEvent as InputEvent).inputType === "insertFromPaste" && parseAmount(typed) === null) return
  const grouped = groupThousands(typed)
  if (grouped === typed) return

  const digitsAfter = typed.slice(input.selectionEnd ?? typed.length).replace(/\D/g, "").length
  input.value = grouped
  let cursor = grouped.length
  for (let left = digitsAfter; left > 0; cursor--) if (/\d/.test(grouped[cursor - 1])) left--
  input.setSelectionRange(cursor, cursor)
}

/** An input for shillings that shows 50,000 while someone types 50000. Use it for every amount. */
export function AmountInput(props: Omit<ComponentProps<typeof Input>, "onChange" | "value" | "type">) {
  return <Input inputMode="numeric" autoComplete="off" {...props} onChange={addCommas} />
}
