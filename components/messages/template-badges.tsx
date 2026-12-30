import { Badge } from "@/components/ui/badge"
import type { Template } from "@/lib/messages/templates"

/** What is special about a template. Nothing for an original that just works. */
export function TemplateBadges({ template: t }: { template: Template }) {
  return (
    <>
      {t.needs && <Badge variant="outline">Can&apos;t be sent yet</Badge>}
      {t.own ? <Badge variant="secondary">Your own</Badge> : t.changed && <Badge variant="secondary">Changed</Badge>}
      {!t.active && <Badge variant="outline">Off</Badge>}
      {t.archived && <Badge variant="outline">Archived</Badge>}
      {!t.SW.body && <Badge variant="destructive">No Swahili</Badge>}
      {!t.EN.body && <Badge variant="destructive">No English</Badge>}
    </>
  )
}
