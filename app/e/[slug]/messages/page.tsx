import { notFound, redirect } from "next/navigation";
import { EventLink } from "@/components/event/page-area";
import { ListFilter } from "@/components/list-filter";
import { ListSearch } from "@/components/list-search";
import { MessagesHeading } from "@/components/messages/messages-heading";
import { NewTemplateButton, TemplateActions } from "@/components/messages/template-dialogs";
import { TemplateBadges } from "@/components/messages/template-badges";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getEventContext } from "@/lib/event-context";
import { listHref, readListParams } from "@/lib/list-params";
import { AUDIENCES } from "@/lib/messages/audiences";
import { CATEGORIES } from "@/lib/messages/catalogue";
import { loadTemplates, type Template } from "@/lib/messages/templates";
import { can } from "@/lib/permissions";

// The page before stays until this one is ready: see components/event/page-area.tsx.
export const instant = false;

/** What the list can be narrowed to, besides a category. */
const SHOWN: Record<string, { label: string; holds: (t: Template) => boolean }> = {
  all: { label: "All messages", holds: (t) => !t.archived },
  ...Object.fromEntries(CATEGORIES.map((c, i) => [`c${i}`, { label: c, holds: (t: Template) => !t.archived && t.category === c }])),
  changed: { label: "Changed or your own", holds: (t) => !t.archived && (t.changed || t.own) },
  off: { label: "Turned off", holds: (t) => !t.archived && !t.active },
  untranslated: { label: "Missing a language", holds: (t) => !t.archived && (!t.SW.body || !t.EN.body) },
  archived: { label: "Archived", holds: (t) => t.archived },
};

export default async function TemplatesPage({ params, searchParams }: PageProps<"/e/[slug]/messages">) {
  const { slug } = await params;
  const { event, me } = await getEventContext(slug);
  if (!can(me, "see_templates")) {
    if (can(me, "see_own_messages")) redirect(`/e/${event.slug}/messages/sent`);
    notFound();
  }
  const canEdit = can(me, "edit_templates");
  const query = await searchParams;
  const { search } = readListParams(query);
  const show = typeof query.show === "string" && Object.hasOwn(SHOWN, query.show) ? query.show : "all";
  const path = `/e/${event.slug}/messages`;
  const pathFor = (value: string) => (value === "all" ? path : `${path}?show=${value}`);

  const words = search.toLowerCase().split(" ").filter(Boolean);
  const templates = (await loadTemplates(event.id)).filter((t) => {
    const text = [t.name, t.category, t.SW.body, t.EN.body].join(" ").toLowerCase();
    return SHOWN[show].holds(t) && words.every((word) => text.includes(word));
  });
  const groups = CATEGORIES.map((name) => ({ name, rows: templates.filter((t) => t.category === name) })).filter((g) => g.rows.length > 0);

  return (
    <>
      <MessagesHeading slug={event.slug} me={me} current="Templates" description="What myknot says to people.">
        {canEdit && <NewTemplateButton slug={event.slug} />}
      </MessagesHeading>
      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>{SHOWN[show].label}</CardTitle>
            <CardDescription aria-live="polite">
              {templates.length} {templates.length === 1 ? "message" : "messages"}, by SMS
            </CardDescription>
          </div>
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            <ListFilter
              label="Show"
              value={show}
              choices={Object.entries(SHOWN).map(([value, { label }]) => ({
                value,
                label,
                href: listHref(pathFor(value), { search, page: 1, pageSize: 10 }),
              }))}
            />
            <ListSearch key={show} path={pathFor(show)} search={search} pageSize={10} label="Search name or words" />
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Message</TableHead>
                <TableHead className="hidden lg:table-cell">Goes to</TableHead>
                {canEdit && (
                  <TableHead className="w-0">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                )}
              </TableRow>
            </TableHeader>
            {groups.length === 0 && (
              <TableBody>
                <TableRow>
                  <TableCell colSpan={3} className="py-10 text-center wrap-anywhere whitespace-normal text-muted-foreground">
                    {search ? `No message matches “${search}”.` : "Nothing here."}
                  </TableCell>
                </TableRow>
              </TableBody>
            )}
            {groups.map(({ name, rows }) => (
              <TableBody key={name}>
                <TableRow className="hover:bg-transparent">
                  <TableHead colSpan={3} scope="rowgroup" className="pt-4 text-muted-foreground">
                    {name}
                  </TableHead>
                </TableRow>
                {rows.map((t) => (
                  <TableRow key={t.key}>
                    <TableCell className="w-full max-w-0 whitespace-normal">
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <EventLink
                          href={`${path}/templates/${t.key}`}
                          className="font-medium wrap-anywhere underline-offset-4 hover:underline"
                        >
                          {t.name}
                        </EventLink>
                        <TemplateBadges template={t} />
                      </span>
                      <span className="block truncate text-muted-foreground">{t.EN.body ?? t.SW.body}</span>
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground lg:table-cell">{AUDIENCES[t.audience]}</TableCell>
                    {canEdit && (
                      <TableCell>
                        <TemplateActions slug={event.slug} template={{ ...pick(t), canSend: !t.needs }} />
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            ))}
          </Table>
        </CardContent>
      </Card>
    </>
  );
}

const pick = ({ key, name, own, active, archived }: Template) => ({ key, name, own, active, archived });
