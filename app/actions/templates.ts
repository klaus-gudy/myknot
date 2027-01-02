"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireId, requirePermission } from "@/lib/action-context";
import { Prisma } from "@/lib/generated/prisma/client";
import { differences, record } from "@/lib/history";
import { OWN_AUDIENCES } from "@/lib/messages/audiences";
import { isUsable, loadTemplate, saveEmail, saveText, templateRow } from "@/lib/messages/templates";
import { MAX_DAYS, TRIGGERS, audiencesFor, isTrigger, ruleTime } from "@/lib/messages/triggers";
import { prisma } from "@/lib/prisma";

const templateName = async (eventId: string, key: string) => (await loadTemplate(eventId, key))?.name;

const requireEditor = (slug: string) => requirePermission(slug, "edit_templates", "edit message templates");

/** Saves the text in one language as a new version, or brings the original back with null. */
export async function saveTemplateText(
  slug: string,
  key: string,
  language: "SW" | "EN",
  body: string | null,
  from: number,
): Promise<{ problems: string[] } | undefined> {
  const { event, me } = await requireEditor(slug);
  if (language !== "SW" && language !== "EN") throw new Error("Invalid language");
  if ((body !== null && typeof body !== "string") || !Number.isInteger(from)) throw new Error("Invalid text");
  const refused = await saveText(event.id, me.userId, requireId(key, "template"), language, body, from);
  if (!refused) {
    const changes = [{ what: language === "SW" ? "Kiswahili" : "English", after: body === null ? "the original again" : "a new text" }];
    await record(prisma, { eventId: event.id, actorId: me.userId, kind: "text_changed", subject: await templateName(event.id, key), changes });
  }
  revalidatePath(`/e/${slug}/messages`, "layout");
  return refused ?? undefined;
}

/** Saves a template's email in one language as a new version, or makes it the SMS text again with null. */
export async function saveTemplateEmail(
  slug: string,
  key: string,
  language: "SW" | "EN",
  email: { subject: string; body: string } | null,
  from: number,
): Promise<{ problems: string[] } | undefined> {
  const { event, me } = await requireEditor(slug);
  if (language !== "SW" && language !== "EN") throw new Error("Invalid language");
  const isText = email === null || (typeof email?.subject === "string" && typeof email.body === "string");
  if (!isText || !Number.isInteger(from)) throw new Error("Invalid text");
  const refused = await saveEmail(event.id, me.userId, requireId(key, "template"), language, email, from);
  if (!refused) {
    const what = `Email in ${language === "SW" ? "Kiswahili" : "English"}`;
    const changes = [{ what, after: email === null ? "the SMS text again" : "a new text" }];
    await record(prisma, { eventId: event.id, actorId: me.userId, kind: "text_changed", subject: await templateName(event.id, key), changes });
  }
  revalidatePath(`/e/${slug}/messages`, "layout");
  return refused ?? undefined;
}

export type NewTemplateState = { error: string } | undefined;

/** Makes a template of the event's own: empty, or a copy of another. */
export async function createTemplate(slug: string, _state: NewTemplateState, formData: FormData): Promise<NewTemplateState> {
  const { event, me } = await requireEditor(slug);
  const name = String(formData.get("name") ?? "").replace(/\s+/g, " ").trim();
  if (name.length < 3 || name.length > 60) return { error: "Enter a name between 3 and 60 characters." };
  const copyOf = String(formData.get("copyOf") ?? "");
  const source = copyOf ? await loadTemplate(event.id, copyOf) : null;
  if (copyOf && !source) return { error: "The template to copy is gone." };
  if (source?.needs) return { error: "This template can't be sent yet, so there is nothing to copy it for." };
  const audience = source?.audience ?? OWN_AUDIENCES.find((a) => a === formData.get("audience"));
  if (!audience) return { error: "Choose who it is for." };

  const key = `own_${randomUUID().replaceAll("-", "")}`;
  await prisma.messageTemplate.create({
    data: {
      eventId: event.id,
      key,
      name,
      category: source?.category ?? "Invitations and news",
      audience,
      texts: {
        create: (["SW", "EN"] as const).flatMap((language) => {
          const body = source?.[language].body;
          const email = source?.email[language];
          const by = { language, version: 1, editedById: me.userId };
          return [
            ...(body ? [{ ...by, body }] : []),
            ...(email?.body ? [{ ...by, channel: "EMAIL" as const, subject: email.subject, body: email.body }] : []),
          ];
        }),
      },
    },
  });
  await record(prisma, { eventId: event.id, actorId: me.userId, kind: "template_added", subject: name });
  revalidatePath(`/e/${slug}/messages`, "layout");
  redirect(`/e/${event.slug}/messages/templates/${key}`);
}

/** Turns a template on or off, or archives one of the event's own. Rules that use it then send nothing. */
export async function setTemplateState(slug: string, key: string, change: "on" | "off" | "archive" | "unarchive") {
  const { event, me } = await requireEditor(slug);
  const template = await loadTemplate(event.id, requireId(key, "template"));
  if (!template) throw new Error("No such template");
  if (!["on", "off", "archive", "unarchive"].includes(change)) throw new Error("Invalid change");
  if (change.endsWith("archive") && !template.own) throw new Error("Only the event's own templates can be archived");
  const row = await prisma.$transaction((tx) => templateRow(tx, event.id, template.key));
  await prisma.messageTemplate.update({
    where: { id: row!.id, eventId: event.id },
    data: change === "on" || change === "off" ? { active: change === "on" } : { archivedAt: change === "archive" ? new Date() : null },
  });
  const now = { on: "turned on", off: "turned off", archive: "archived", unarchive: "brought back" }[change];
  await record(prisma, { eventId: event.id, actorId: me.userId, kind: "template_state", subject: template.name, changes: [{ what: "Now", after: now }] });
  revalidatePath(`/e/${slug}/messages`, "layout");
}

const requireRules = (slug: string) => requirePermission(slug, "manage_message_rules", "change automatic messages");

const ruleText = ({ trigger, days }: { trigger: string; days: number }) => (isTrigger(trigger) ? ruleTime(trigger, days) : trigger);

export type RuleState = { status: "error"; error: string } | { status: "saved" } | undefined;

/** Adds a message that is sent by itself. */
export async function addRule(slug: string, _state: RuleState, formData: FormData): Promise<RuleState> {
  const { event, me } = await requireRules(slug);
  const failed = (error: string): RuleState => ({ status: "error", error });
  const trigger = formData.get("trigger");
  if (!isTrigger(trigger)) return failed("Choose when it is sent.");
  const template = await loadTemplate(event.id, String(formData.get("templateKey") ?? ""));
  if (!isUsable(template) || !audiencesFor(trigger).includes(template.audience)) {
    return failed("Choose a message that fits.");
  }
  let days = 0;
  if (TRIGGERS[trigger].dated) {
    const typed = String(formData.get("days") ?? "0").trim() || "0";
    if (!/^\d{1,3}$/.test(typed) || Number(typed) > MAX_DAYS) return failed(`Enter a number of days up to ${MAX_DAYS}.`);
    days = formData.get("side") === "after" || typed === "0" ? Number(typed) : -Number(typed);
  }
  try {
    await prisma.messageRule.create({ data: { eventId: event.id, trigger, days, templateKey: template.key } });
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;
    return failed("This one is already there.");
  }
  const changes = [{ what: "Sent", after: ruleTime(trigger, days) }];
  await record(prisma, { eventId: event.id, actorId: me.userId, kind: "rule_added", subject: template.name, changes });
  revalidatePath(`/e/${slug}/messages/automatic`);
  return { status: "saved" };
}

export async function setRuleActive(slug: string, ruleId: string, active: boolean) {
  const { event, me } = await requireRules(slug);
  const where = { id: requireId(ruleId, "rule"), eventId: event.id };
  const rule = await prisma.messageRule.findFirst({ where });
  if (rule) {
    await prisma.messageRule.updateMany({ where, data: { active: active === true } });
    const onOff = (on: boolean) => (on ? "on" : "off");
    const changes = differences([{ what: ruleText(rule), before: onOff(rule.active), after: onOff(active === true) }]);
    const subject = await templateName(event.id, rule.templateKey);
    if (changes.length > 0) await record(prisma, { eventId: event.id, actorId: me.userId, kind: "rule_changed", subject, changes });
  }
  revalidatePath(`/e/${slug}/messages/automatic`);
}

export async function deleteRule(slug: string, ruleId: string) {
  const { event, me } = await requireRules(slug);
  const where = { id: requireId(ruleId, "rule"), eventId: event.id };
  const rule = await prisma.messageRule.findFirst({ where });
  if (rule && (await prisma.messageRule.deleteMany({ where })).count > 0) {
    const subject = await templateName(event.id, rule.templateKey);
    const changes = [{ what: "Sent", before: ruleText(rule) }];
    await record(prisma, { eventId: event.id, actorId: me.userId, kind: "rule_deleted", subject, changes });
  }
  revalidatePath(`/e/${slug}/messages/automatic`);
}
