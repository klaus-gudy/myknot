import { EventLink } from "@/components/event/page-area"
import { PageHeading } from "@/components/event/page-heading"
import { can, type Permission } from "@/lib/permissions"
import { cn } from "@/lib/utils"

const PARTS = [
  { title: "Templates", path: "", permission: "see_templates" },
  { title: "Automatic", path: "/automatic", permission: "see_templates" },
  { title: "Sent", path: "/sent", permission: "see_own_messages" },
] as const satisfies { title: string; path: string; permission: Permission }[]

/** The top of the three parts of Messages. A member sees only the parts they may open. */
export function MessagesHeading({
  slug,
  me,
  current,
  description,
  children,
}: {
  slug: string
  me: Parameters<typeof can>[0]
  current: (typeof PARTS)[number]["title"]
  description: string
  children?: React.ReactNode
}) {
  const parts = PARTS.filter((part) => can(me, part.permission))
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageHeading title="Messages" description={description} />
        {children}
      </div>
      {parts.length > 1 && (
        <nav aria-label="Messages" className="flex w-fit gap-1 rounded-lg bg-muted p-1">
          {parts.map((part) => (
            <EventLink
              key={part.title}
              href={`/e/${slug}/messages${part.path}`}
              aria-current={part.title === current ? "page" : undefined}
              className={cn(
                "rounded-md px-3 py-1 text-sm font-medium text-muted-foreground hover:text-foreground",
                part.title === current && "bg-background text-foreground shadow-sm"
              )}
            >
              {part.title}
            </EventLink>
          ))}
        </nav>
      )}
    </div>
  )
}
