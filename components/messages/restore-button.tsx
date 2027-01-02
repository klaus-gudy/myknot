"use client"

import { useState, useTransition } from "react"
import { saveTemplateEmail, saveTemplateText } from "@/app/actions/templates"
import { Button } from "@/components/ui/button"
import { FieldError } from "@/components/ui/field"

/** Saves an earlier text again, as the newest. Nothing is lost by it. */
export function RestoreButton({
  slug,
  templateKey,
  language,
  body,
  subject,
  from,
}: {
  slug: string
  templateKey: string
  language: "SW" | "EN"
  body: string | null
  /** Only for an email. */
  subject?: string
  from: number
}) {
  const [error, setError] = useState<string>()
  const [pending, startTransition] = useTransition()
  return (
    <div className="grid shrink-0 justify-items-end gap-1">
      <Button
        variant="outline"
        size="sm"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const refused = await (subject === undefined
              ? saveTemplateText(slug, templateKey, language, body, from)
              : saveTemplateEmail(slug, templateKey, language, body === null ? null : { subject, body }, from))
            setError(refused?.problems.join(" "))
          })
        }
      >
        {pending ? "Saving…" : "Use again"}
      </Button>
      {error && <FieldError className="max-w-48 text-right">{error}</FieldError>}
    </div>
  )
}
