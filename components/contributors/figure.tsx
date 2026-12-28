import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { EventLink } from "@/components/event/page-area"
import { cn } from "@/lib/utils"

const TONES = { good: "text-chart-4", bad: "text-destructive" } as const

type Props = {
  label: string
  value: string
  note?: string
  tone?: keyof typeof TONES
  link?: { href: string; label: string }
}

/** One amount or count in a card, with an optional line under it. With a link, the whole card opens it. */
export function Figure({ label, value, note, tone, link }: Props) {
  return (
    <Card className="relative">
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle className={cn("text-2xl font-semibold tabular-nums", tone && TONES[tone])}>
          {link ? (
            <EventLink
              href={link.href}
              aria-label={`${value}. ${link.label}`}
              className="underline-offset-4 outline-none after:absolute after:inset-0 after:rounded-xl hover:underline focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
            >
              {value}
            </EventLink>
          ) : (
            value
          )}
        </CardTitle>
        {note && <CardDescription className="tabular-nums">{note}</CardDescription>}
      </CardHeader>
    </Card>
  )
}
