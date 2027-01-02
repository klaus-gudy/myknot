import { EventLink } from "@/components/event/page-area";
import { ListFilter } from "@/components/list-filter";
import { ListFooter } from "@/components/list-footer";
import { ListSearch } from "@/components/list-search";
import { MessagesHeading } from "@/components/messages/messages-heading";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireView } from "@/lib/event-context";
import { listHref, readListParams } from "@/lib/list-params";
import { SENT_FILTERS, messagesOf, pageOfMessages, type SentFilter } from "@/lib/messages/sent";

// The page before stays until this one is ready: see components/event/page-area.tsx.
export const instant = false;

export default async function SentPage({ params, searchParams }: PageProps<"/e/[slug]/messages/sent">) {
  const { slug } = await params;
  const { event, me } = await requireView(slug, "see_own_messages");
  const ownerId = messagesOf(me);
  const seesAll = ownerId === undefined;
  const query = await searchParams;
  const { search, page: asked, pageSize } = readListParams(query);
  const filter = Object.keys(SENT_FILTERS).find((f): f is SentFilter => f === query.show);
  const { messages, total, matches, page, pageCount } = await pageOfMessages(
    event.id,
    ownerId,
    { search, page: asked, pageSize },
    filter,
  );
  const base = `/e/${event.slug}/messages/sent`;
  const pathFor = (value?: string) => (value ? `${base}?show=${value}` : base);
  const path = pathFor(filter);
  const choice = (value: string, label: string, to?: string) => ({
    value,
    label,
    href: listHref(pathFor(to), { search, page: 1, pageSize }),
  });

  return (
    <>
      <MessagesHeading
        slug={event.slug}
        me={me}
        current="Sent"
        description={seesAll ? "Every message of this event." : "Messages to your people."}
      />
      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>{filter ? SENT_FILTERS[filter].label : "All messages"}</CardTitle>
            <CardDescription aria-live="polite">
              {(search || filter) && `${matches} of `}
              {total} {total === 1 ? "message" : "messages"}
            </CardDescription>
          </div>
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            <ListFilter
              label="Show"
              value={filter ?? "all"}
              choices={[
                choice("all", "All messages"),
                ...Object.entries(SENT_FILTERS).map(([value, { label }]) => choice(value, label, value)),
              ]}
            />
            <ListSearch key={path} path={path} search={search} pageSize={pageSize} label="Search name" />
          </div>
        </CardHeader>
        <CardContent>
          {messages.length === 0 ? (
            <p className="py-10 text-center text-sm wrap-anywhere text-muted-foreground">
              {search ? `No one matches “${search}”.` : total === 0 ? "Nothing was sent yet." : "Nothing here."}
            </p>
          ) : (
            <ul className="divide-y">
              {messages.map((m) => (
                <li key={m.id} className="py-3 text-sm">
                  <details className="group">
                    <summary className="flex cursor-pointer items-start justify-between gap-4 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      <span className="grid gap-0.5">
                        <span className="font-medium wrap-anywhere">
                          {m.isTest ? "Test" : (m.to?.name ?? "Someone deleted since")}
                        </span>
                        <span className="text-muted-foreground wrap-anywhere">{m.template}</span>
                      </span>
                      <span className="grid shrink-0 justify-items-end gap-0.5">
                        <span className={m.failed ? "text-destructive" : undefined}>{m.status}</span>
                        <span className="text-xs text-muted-foreground">{m.sent ?? m.asked}</span>
                      </span>
                    </summary>
                    <div className="mt-3 grid gap-3">
                      <p className="rounded-lg bg-muted p-3 wrap-anywhere whitespace-pre-line">
                        {m.subject && <span className="mb-2 block font-medium">{m.subject}</span>}
                        {m.text ?? "The text is written when it is sent."}
                      </p>
                      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-muted-foreground [&_dd]:wrap-anywhere">
                        {m.problem && <Fact name="Why">{m.problem}</Fact>}
                        <Fact name="Started">{m.why}</Fact>
                        <Fact name="Asked for">{m.asked}</Fact>
                        {m.planned && <Fact name="Planned">{m.planned}</Fact>}
                        {m.sent && <Fact name={m.channel === "WHATSAPP" ? "Opened" : "Sent"}>{m.sent}</Fact>}
                        <Fact name="Language">{m.language}</Fact>
                        {m.version !== null && <Fact name="Text">{m.version === 0 ? (m.channel === "EMAIL" ? "The same as the SMS" : "The original") : `Version ${m.version}`}</Fact>}
                        {m.channel !== "WHATSAPP" && <Fact name="Uses">{m.channel === "EMAIL" ? "1 email" : `${m.parts} SMS`}</Fact>}
                        {m.tries > 1 && <Fact name="Tries">{m.tries}</Fact>}
                        {m.reference && <Fact name="Reference">{m.reference}</Fact>}
                      </dl>
                      {m.to && (
                        <EventLink
                          href={`/e/${event.slug}/contributors/${m.to.id}`}
                          className="w-fit underline underline-offset-4"
                        >
                          Open {m.to.name}
                        </EventLink>
                      )}
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          )}
          <ListFooter path={path} search={search} page={page} pageSize={pageSize} pageCount={pageCount} matches={matches} />
        </CardContent>
      </Card>
    </>
  );
}

function Fact({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <>
      <dt>{name}</dt>
      <dd className="text-foreground">{children}</dd>
    </>
  );
}
