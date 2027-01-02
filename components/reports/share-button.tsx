"use client"

import { useState } from "react"
import { Check, Share2 } from "lucide-react"
import { Button } from "@/components/ui/button"

/** Opens what the phone can share with, such as WhatsApp. Where there is nothing like that, it copies the text. */
export function ShareButton({ text }: { text: string }) {
  const [done, setDone] = useState<string>()
  async function share() {
    try {
      if (navigator.share) return await navigator.share({ text })
      await navigator.clipboard.writeText(text)
      setDone("Copied")
    } catch (error) {
      // Closing the phone's own menu is no problem.
      if ((error as Error).name !== "AbortError") setDone("Couldn't copy")
    }
  }
  return (
    <Button onClick={share}>
      {done === "Copied" ? <Check /> : <Share2 />}
      <span aria-live="polite">{done ?? "Send as text"}</span>
    </Button>
  )
}
