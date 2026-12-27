import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { EventLink } from "@/components/event/page-area"

type Props = { label: string; value: string; note?: string; link?: { href: string; label: string } }

/** One amount or count in a card, with an optional line under it. With a link, the whole card opens it. */
export function Figure({ label, value, note, link }: Props) {
  return (
    <Card className="relative">
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-2xl tabular-nums">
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
