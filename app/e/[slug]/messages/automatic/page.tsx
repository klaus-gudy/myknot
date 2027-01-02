import { MessagesHeading } from "@/components/messages/messages-heading";
import { AddRuleButton, RuleActions } from "@/components/messages/rule-dialogs";
import { EventLink } from "@/components/event/page-area";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { STATUSES } from "@/lib/event-status";
import { requireView } from "@/lib/event-context";
import { readPlaceholders } from "@/lib/messages/engine";
import { smsUsed } from "@/lib/messages/queue";
import { isUsable, loadTemplates } from "@/lib/messages/templates";
import { TRIGGERS, isTrigger, ruleTime, type Trigger } from "@/lib/messages/triggers";
import { missingDetails } from "@/lib/messages/values";
import { can } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

// The page before stays until this one is ready: see components/event/page-area.tsx.
export const instant = false;

export default async function AutomaticPage({ params }: PageProps<"/e/[slug]/messages/automatic">) {
  const { slug } = await params;
  const { event, me } = await requireView(slug, "see_templates");
  const canManage = can(me, "manage_message_rules");
  const [stored, templates, empty, used, details] = await Promise.all([
    prisma.messageRule.findMany({ where: { eventId: event.id } }),
    loadTemplates(event.id),
    missingDetails(event.id),
    smsUsed(prisma, event.id),
    prisma.event.findUniqueOrThrow({ where: { id: event.id }, select: { weddingDate: true, contributionDeadline: true } }),
  ]);
  const order = Object.keys(TRIGGERS);
  const rules = stored
    .flatMap((rule) => (isTrigger(rule.trigger) ? [{ ...rule, trigger: rule.trigger as Trigger }] : []))
    .sort((a, b) => order.indexOf(a.trigger) - order.indexOf(b.trigger) || a.days - b.days);

  /** Why a rule that is on sends nothing. */
  const blocked = (rule: (typeof rules)[number]) => {
    const template = templates.find((t) => t.key === rule.templateKey) ?? null;
    if (!isUsable(template)) return "Its message is turned off";
    if (rule.trigger === "wedding" && !details.weddingDate) return "The wedding date is empty";
    if (rule.trigger === "deadline" && !details.contributionDeadline) return "The contribution deadline is empty";
    const lacks = [template.SW.body, template.EN.body]
      .flatMap((body) => (body ? readPlaceholders(body).placeholders : []))
      .filter((p) => !p.fallback && empty.includes(p.key));
    if (lacks.length > 0) return `Empty under Wedding details: ${[...new Set(lacks.map((p) => `{{${p.key}}}`))].join(", ")}`;
    return null;
  };

  return (
    <>
      <MessagesHeading slug={event.slug} me={me} current="Automatic" description="Sent by itself when something happens.">
        {canManage && (
          <AddRuleButton
            slug={event.slug}
            templates={templates.filter(isUsable).map(({ key, name, audience }) => ({ key, name, audience }))}
          />
        )}
      </MessagesHeading>
      <p className="text-sm text-muted-foreground">
        {event.status !== "COLLECTING"
          ? `${STATUSES[event.status].name}: ${STATUSES[event.status].meaning}`
          : event.smsLimit === 0 && event.emailLimit === 0
            ? "Nothing goes out until this event is allowed to send messages."
            : event.smsLimit === 0
              ? "Everything goes out by email, as this event may not send SMS."
              : `The event has ${Math.max(0, event.smsLimit - used)} SMS left. When they run out, nobody else gets one.${event.emailLimit > 0 ? " Those who can't get an SMS get an email." : ""}`}
      </p>
      <Card>
        <CardContent>
          {rules.length === 0 ? (
            <div className="py-12 text-center">
              <h2 className="font-medium">Nothing is sent by itself yet</h2>
              <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
                {canManage
                  ? "Add one to thank people when a payment is recorded, or to remind them before the deadline."
                  : "Whoever manages messages can add some."}
              </p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead className="hidden sm:table-cell">Message</TableHead>
                  {canManage && (
                    <TableHead className="w-0">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rules.map((rule) => {
                  const template = templates.find((t) => t.key === rule.templateKey);
                  const problem = rule.active ? blocked(rule) : null;
                  const link = (
                    <EventLink
                      href={`/e/${event.slug}/messages/templates/${rule.templateKey}`}
                      className="underline-offset-4 hover:underline"
                    >
                      {template?.name ?? "A message that is gone"}
                    </EventLink>
                  );
                  const when = ruleTime(rule.trigger, rule.days);
                  return (
                    <TableRow key={rule.id}>
                      <TableCell className="wrap-anywhere whitespace-normal">
                        <span className="flex flex-wrap items-center gap-2 font-medium">
                          {when}
                          {!rule.active && <Badge variant="outline">Off</Badge>}
                        </span>
                        <span className="block text-muted-foreground sm:hidden">{link}</span>
                        {problem && <span className="block text-xs text-destructive">{problem}</span>}
                      </TableCell>
                      <TableCell className="hidden wrap-anywhere whitespace-normal sm:table-cell">{link}</TableCell>
                      {canManage && (
                        <TableCell>
                          <RuleActions slug={event.slug} rule={{ id: rule.id, active: rule.active, when }} />
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </>
  );
}
