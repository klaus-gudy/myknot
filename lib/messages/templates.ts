import { isAudience, type Audience } from "@/lib/messages/audiences";
import { CATALOGUE, findOriginal } from "@/lib/messages/catalogue";
import { MAX_EMAIL, subjectProblems, templateProblems } from "@/lib/messages/engine";
import { Prisma, type MessageChannel, type MessageLanguage } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";

// An event's templates: the originals, with what it changed, and its own.

type Db = Prisma.TransactionClient;
type Text = { body: string | null; version: number };
/** An email's own text. Without a body the SMS text is used. */
type EmailText = Text & { subject: string | null };

/** The subject until an email gets its own text. */
export const DEFAULT_SUBJECT = "{{wedding_name}}";

export type Template = {
  key: string;
  name: string;
  category: string;
  audience: Audience;
  /** Why it can't be sent yet, or null. */
  needs: string | null;
  /** Made by the event, so there is no original to go back to. */
  own: boolean;
  changed: boolean;
  active: boolean;
  archived: boolean;
  /** The text used now in each language. `version` 0 is the original, and a null body means there is none. */
  SW: Text;
  EN: Text;
  email: Record<MessageLanguage, EmailText>;
};

const LANGUAGES = ["SW", "EN"] as const;

/** All the event's templates, or only the one with this key. */
export async function loadTemplates(eventId: string, key?: string, db: Db = prisma): Promise<Template[]> {
  const stored = await db.messageTemplate.findMany({
    where: { eventId, key },
    include: { texts: { orderBy: { version: "desc" }, distinct: ["channel", "language"] } },
    orderBy: { createdAt: "asc" },
  });
  const byKey = new Map(stored.map((row) => [row.key, row]));
  const merge = (row: (typeof stored)[number] | undefined, original: (typeof CATALOGUE)[number] | undefined) => {
    const texts = Object.fromEntries(
      LANGUAGES.map((language) => {
        const text = row?.texts.find((t) => t.channel === "SMS" && t.language === language);
        return [language, { body: text?.body ?? original?.[language] ?? null, version: text?.version ?? 0 }];
      }),
    ) as Record<MessageLanguage, Text>;
    const email = Object.fromEntries(
      LANGUAGES.map((language) => {
        const text = row?.texts.find((t) => t.channel === "EMAIL" && t.language === language);
        return [language, { subject: text?.subject ?? null, body: text?.body ?? null, version: text?.version ?? 0 }];
      }),
    ) as Record<MessageLanguage, EmailText>;
    return {
      active: row?.active ?? true,
      archived: Boolean(row?.archivedAt),
      changed: row?.texts.some((t) => t.body !== null) ?? false,
      ...texts,
      email,
    };
  };
  const originals = CATALOGUE.filter((o) => key === undefined || o.key === key).map((o) => ({
    key: o.key,
    name: o.name,
    category: o.category as string,
    audience: o.audience,
    needs: o.needs ?? null,
    own: false,
    ...merge(byKey.get(o.key), o),
  }));
  const own = stored.flatMap((row) =>
    findOriginal(row.key) || !isAudience(row.audience)
      ? []
      : [{ key: row.key, name: row.name ?? row.key, category: row.category ?? "", audience: row.audience, needs: null, own: true, ...merge(row, undefined) }],
  );
  return [...originals, ...own];
}

export const loadTemplate = async (eventId: string, key: string, db?: Db) => (await loadTemplates(eventId, key, db))[0] ?? null;

/** Whether it may be sent at all. Whether the text can be finished is seen for each person. */
export const isUsable = (template: Template | null): template is Template =>
  template !== null && template.active && !template.archived && !template.needs && Boolean(template.SW.body || template.EN.body);

/** Every text and subject of a template, to see what it tells. */
export const allTexts = ({ SW, EN, email }: Template) =>
  [SW.body, EN.body, ...LANGUAGES.flatMap((language) => [email[language].subject, email[language].body])];

/** The text in this language, or in the other one if it isn't translated. Null if there is none at all. */
export function textIn(template: Template, language: MessageLanguage, channel: MessageChannel = "SMS") {
  const other = language === "SW" ? "EN" : "SW";
  for (const candidate of [language, other] as const) {
    const own = template.email[candidate];
    if (channel === "EMAIL" && own.body) {
      return { subject: own.subject ?? DEFAULT_SUBJECT, body: own.body, version: own.version, language: candidate };
    }
    const { body, version } = template[candidate];
    const subject = channel === "EMAIL" ? DEFAULT_SUBJECT : null;
    if (body) return { subject, body, version: channel === "EMAIL" ? 0 : version, language: candidate };
  }
  return null;
}

/** The event's row for a template, made when it is first changed. */
export async function templateRow(tx: Db, eventId: string, key: string) {
  const found = await tx.messageTemplate.findUnique({ where: { eventId_key: { eventId, key } } });
  if (found) return found;
  if (!findOriginal(key)) return null;
  return tx.messageTemplate.upsert({ where: { eventId_key: { eventId, key } }, create: { eventId, key }, update: {} });
}

/**
 * Saves a new version of the text in one language. `from` is the version it was
 * written from: if someone saved another since, nothing is saved. An empty body
 * brings the original back, or leaves an own template without this language.
 */
export async function saveText(
  eventId: string,
  userId: string,
  key: string,
  language: MessageLanguage,
  body: string | null,
  from: number,
): Promise<{ problems: string[] } | null> {
  const template = await loadTemplate(eventId, key);
  if (!template) return { problems: ["This template is gone."] };
  const text = body?.trim() || null;
  const problems = text ? templateProblems(text, template.audience) : [];
  if (problems.length > 0) return { problems };
  if (!text && template.own && !template[language === "SW" ? "EN" : "SW"].body) {
    return { problems: ["Keep the text in at least one language."] };
  }
  if (template[language].version !== from) return CHANGED_MEANWHILE;
  if (template[language].body === text || (!text && from === 0)) return null;
  return keepVersion(eventId, userId, key, { channel: "SMS", language, subject: null, body: text }, from);
}

/** The same for a template's email. Null brings the SMS text back. */
export async function saveEmail(
  eventId: string,
  userId: string,
  key: string,
  language: MessageLanguage,
  email: { subject: string; body: string } | null,
  from: number,
): Promise<{ problems: string[] } | null> {
  const template = await loadTemplate(eventId, key);
  if (!template) return { problems: ["This template is gone."] };
  const text = { subject: email && email.subject.replace(/\s+/g, " ").trim(), body: email && email.body.trim() };
  const problems = email
    ? [...subjectProblems(text.subject!, template.audience), ...templateProblems(text.body!, template.audience, MAX_EMAIL)]
    : [];
  if (problems.length > 0) return { problems: [...new Set(problems)] };
  const before = template.email[language];
  if (before.version !== from) return CHANGED_MEANWHILE;
  if (before.body === text.body && before.subject === text.subject) return null;
  return keepVersion(eventId, userId, key, { channel: "EMAIL", language, ...text }, from);
}

const CHANGED_MEANWHILE = { problems: ["Someone else changed this text just now. Copy yours, and open the page again."] };

async function keepVersion(
  eventId: string,
  userId: string,
  key: string,
  text: { channel: MessageChannel; language: MessageLanguage; subject: string | null; body: string | null },
  from: number,
) {
  try {
    await prisma.$transaction(async (tx) => {
      const row = await templateRow(tx, eventId, key);
      await tx.messageText.create({
        data: { ...text, templateId: row!.id, version: from + 1, editedById: userId },
      });
    });
  } catch (error) {
    // Both saved at the same moment, and the database took only one.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return CHANGED_MEANWHILE;
    throw error;
  }
  return null;
}

/** Every saved version of a template, latest first, with who saved it. */
export async function templateHistory(eventId: string, key: string) {
  const texts = await prisma.messageText.findMany({
    where: { template: { eventId, key } },
    include: { editedBy: { select: { name: true } } },
    orderBy: [{ createdAt: "desc" }, { version: "desc" }],
  });
  return texts.map(({ channel, language, version, subject, body, createdAt, editedBy }) => ({
    isEmail: channel === "EMAIL",
    language,
    version,
    subject,
    body: body ?? (channel === "SMS" ? (findOriginal(key)?.[language] ?? null) : null),
    isOriginal: body === null,
    createdAt,
    by: editedBy?.name ?? "Someone who left",
  }));
}
