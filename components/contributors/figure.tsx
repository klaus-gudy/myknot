import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

/** One amount or count in a card, with an optional line under it. */
export function Figure({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <Card>
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-2xl tabular-nums">{value}</CardTitle>
        {note && <CardDescription className="tabular-nums">{note}</CardDescription>}
      </CardHeader>
    </Card>
  )
}
