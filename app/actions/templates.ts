"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireId, requirePermission } from "@/lib/action-context";
import { Prisma } from "@/lib/generated/prisma/client";
import { OWN_AUDIENCES } from "@/lib/messages/audiences";
import { isUsable, loadTemplate, saveText, templateRow } from "@/lib/messages/templates";
import { MAX_DAYS, TRIGGERS, audiencesFor, isTrigger } from "@/lib/messages/triggers";
import { prisma } from "@/lib/prisma";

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
          return body ? [{ language, version: 1, body, editedById: me.userId }] : [];
        }),
      },
    },
  });
  revalidatePath(`/e/${slug}/messages`, "layout");
  redirect(`/e/${event.slug}/messages/templates/${key}`);
}

/** Turns a template on or off, or archives one of the event's own. Rules that use it then send nothing. */
export async function setTemplateState(slug: string, key: string, change: "on" | "off" | "archive" | "unarchive") {
  const { event } = await requireEditor(slug);
  const template = await loadTemplate(event.id, requireId(key, "template"));
  if (!template) throw new Error("No such template");
  if (!["on", "off", "archive", "unarchive"].includes(change)) throw new Error("Invalid change");
  if (change.endsWith("archive") && !template.own) throw new Error("Only the event's own templates can be archived");
  const row = await prisma.$transaction((tx) => templateRow(tx, event.id, template.key));
  await prisma.messageTemplate.update({
    where: { id: row!.id, eventId: event.id },
    data: change === "on" || change === "off" ? { active: change === "on" } : { archivedAt: change === "archive" ? new Date() : null },
  });
  revalidatePath(`/e/${slug}/messages`, "layout");
}

const requireRules = (slug: string) => requirePermission(slug, "manage_message_rules", "change automatic messages");

export type RuleState = { status: "error"; error: string } | { status: "saved" } | undefined;

/** Adds a message that is sent by itself. */
export async function addRule(slug: string, _state: RuleState, formData: FormData): Promise<RuleState> {
  const { event } = await requireRules(slug);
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
  revalidatePath(`/e/${slug}/messages/automatic`);
  return { status: "saved" };
}

export async function setRuleActive(slug: string, ruleId: string, active: boolean) {
  const { event } = await requireRules(slug);
  await prisma.messageRule.updateMany({ where: { id: requireId(ruleId, "rule"), eventId: event.id }, data: { active: active === true } });
  revalidatePath(`/e/${slug}/messages/automatic`);
}

export async function deleteRule(slug: string, ruleId: string) {
  const { event } = await requireRules(slug);
  await prisma.messageRule.deleteMany({ where: { id: requireId(ruleId, "rule"), eventId: event.id } });
  revalidatePath(`/e/${slug}/messages/automatic`);
}
