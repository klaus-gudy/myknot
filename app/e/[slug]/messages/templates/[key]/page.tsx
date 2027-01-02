import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { EventLink } from "@/components/event/page-area";
import { PageHeading } from "@/components/event/page-heading";
import { RestoreButton } from "@/components/messages/restore-button";
import { TemplateActions } from "@/components/messages/template-dialogs";
import { TemplateBadges } from "@/components/messages/template-badges";
import { TextEditor } from "@/components/messages/text-editor";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatTime } from "@/lib/dates";
import { requireView } from "@/lib/event-context";
import { AUDIENCES } from "@/lib/messages/audiences";
import { findOriginal } from "@/lib/messages/catalogue";
import { DEFAULT_SUBJECT, loadTemplate, templateHistory } from "@/lib/messages/templates";
import { missingDetails } from "@/lib/messages/values";
import { can } from "@/lib/permissions";

// The page before stays until this one is ready: see components/event/page-area.tsx.
export const instant = false;

const LANGUAGE = { SW: "Kiswahili", EN: "English" } as const;

export default async function TemplatePage({ params }: PageProps<"/e/[slug]/messages/templates/[key]">) {
  const { slug, key } = await params;
  const { event, me } = await requireView(slug, "see_templates");
  const template = await loadTemplate(event.id, key);
  if (!template) notFound();
  const [history, missing] = await Promise.all([templateHistory(event.id, key), missingDetails(event.id)]);
  const canEdit = can(me, "edit_templates") && !template.archived;
  const canTest = event.smsLimit > 0 && can(me, "send_sms") && !template.needs;
  const { name, own, active, archived } = template;

  return (
    <>
      <div className="grid gap-3">
        <EventLink
          href={`/e/${event.slug}/messages`}
          className="flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Messages
        </EventLink>
        <div className="flex items-start justify-between gap-4">
          <div className="grid gap-2">
            <PageHeading title={name} description={`Goes to: ${AUDIENCES[template.audience].toLowerCase()}`} />
            <div className="flex flex-wrap gap-2 empty:hidden">
              <TemplateBadges template={template} />
            </div>
          </div>
          {can(me, "edit_templates") && (
            <TemplateActions slug={event.slug} template={{ key, name, own, active, archived, canSend: !template.needs }} />
          )}
        </div>
        {template.needs && <p className="text-sm text-muted-foreground">It can&apos;t be sent yet. {template.needs}</p>}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {(["SW", "EN"] as const).map((language) => (
          <TextEditor
            // A saved text starts a fresh editor.
            key={`${language}-${template[language].version}`}
            slug={event.slug}
            templateKey={key}
            language={language}
            title={LANGUAGE[language]}
            audience={template.audience}
            body={template[language].body}
            version={template[language].version}
            original={findOriginal(key)?.[language] ?? null}
            missing={missing}
            canEdit={canEdit}
            canTest={canTest}
          />
        ))}
      </div>

      {/* Only for events that may send email: without it, it would be a text for nothing. */}
      {event.emailLimit > 0 && (
        <div className="grid gap-3">
          <h2 className="font-medium">Email</h2>
          <div className="grid gap-6 lg:grid-cols-2">
            {(["SW", "EN"] as const).map((language) => {
              const email = template.email[language];
              const sms = template[language];
              return (
                <TextEditor
                  key={`${language}-${email.version}-${sms.version}`}
                  slug={event.slug}
                  templateKey={key}
                  language={language}
                  title={LANGUAGE[language]}
                  audience={template.audience}
                  body={email.body ?? sms.body}
                  version={email.version}
                  original={null}
                  missing={missing}
                  canEdit={canEdit}
                  canTest={false}
                  email={{ subject: email.subject ?? DEFAULT_SUBJECT, isOwn: email.body !== null }}
                />
              );
            })}
          </div>
        </div>
      )}

      {history.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Earlier texts</CardTitle>
            <CardDescription>Every saved text, latest first.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {history.map((h) => (
                <li key={`${h.isEmail}-${h.language}-${h.version}`} className="flex items-start justify-between gap-4 py-3 text-sm">
                  <div className="grid gap-1">
                    <span className="text-muted-foreground">
                      {h.isEmail && "Email in "}
                      {LANGUAGE[h.language]} {h.version} · {h.by} · {formatTime(h.createdAt)}
                      {h.isOriginal && (h.isEmail ? " · back to the SMS text" : " · back to the original")}
                    </span>
                    {h.subject && <span className="font-medium wrap-anywhere">{h.subject}</span>}
                    {(h.body !== null || !h.isEmail) && (
                      <span className="wrap-anywhere whitespace-pre-line">{h.body ?? "No text"}</span>
                    )}
                  </div>
                  {canEdit &&
                    (h.version === (h.isEmail ? template.email : template)[h.language].version ? (
                      <span className="shrink-0 text-muted-foreground">Used now</span>
                    ) : (
                      <RestoreButton
                        slug={event.slug}
                        templateKey={key}
                        language={h.language}
                        body={h.isOriginal ? null : h.body}
                        subject={h.isEmail ? (h.subject ?? "") : undefined}
                        from={(h.isEmail ? template.email : template)[h.language].version}
                      />
                    ))}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </>
  );
}
