import { GROUPS_FOR, type Audience } from "@/lib/messages/audiences";
import { findVariable } from "@/lib/messages/variables";

// Fills in templates. It understands {{name}} and {{name|default:Some words}},
// and nothing else: no conditions and no code. A value is put in as it is and
// never read as a template itself. This runs in the browser too, for the preview.

const PLACEHOLDER = /\{\{\s*([a-z][a-z0-9_]*)\s*(?:\|\s*default:([^{}|]*))?\}\}/g;

/** The longest text an SMS provider takes. */
export const MAX_TEXT = 918;
/** The longest email and subject myknot keeps. */
export const MAX_EMAIL = 5000;
const MAX_SUBJECT = 150;

export type Placeholder = { key: string; fallback: string | null };

/** The variables in a template, and whether something else is in curly brackets. */
export function readPlaceholders(template: string): { placeholders: Placeholder[]; broken: boolean } {
  const placeholders = [...template.matchAll(PLACEHOLDER)].map(([, key, fallback]) => ({
    key,
    fallback: fallback?.trim() || null,
  }));
  return { placeholders, broken: /[{}]/.test(template.replace(PLACEHOLDER, "")) };
}

/** What is wrong with a template for this audience, in words for whoever writes it. Empty if it can be used. */
export function templateProblems(template: string, audience: Audience, longest = MAX_TEXT): string[] {
  const { placeholders, broken } = readPlaceholders(template);
  const problems: string[] = [];
  if (!template.trim()) problems.push("Write a message first.");
  if (template.length > longest) problems.push(`Keep it under ${longest} characters.`);
  if (broken) problems.push("A variable isn't written right. It looks like {{guest}} or {{guest|default:friend}}.");
  for (const key of new Set(placeholders.map((p) => p.key))) {
    const variable = findVariable(key);
    if (!variable) problems.push(`There is no variable {{${key}}}.`);
    else if (variable.needs) problems.push(`{{${key}}} can't be used yet: ${variable.needs}`);
    else if (!GROUPS_FOR[audience].includes(variable.group)) {
      problems.push(`{{${key}}} is about a ${variable.group.toLowerCase()}, which this message isn't.`);
    }
  }
  return problems;
}

/** The same for the subject of an email. */
export const subjectProblems = (subject: string, audience: Audience) =>
  subject.trim() ? templateProblems(subject, audience, MAX_SUBJECT) : ["Write a subject first."];

/** Quotes, dashes and spaces that make an SMS cost more become plain ones. Letters stay as they are. */
export function tidy(text: string): string {
  return text
    .normalize("NFC")
    .replace(/[‘’ʼ`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/…/g, "...")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .trim();
}

/** The finished text, or the variables that have neither a value nor a default. Then nothing may be sent. */
export function render(
  template: string,
  values: Record<string, string | null | undefined>,
): { text: string; missing: null } | { text: null; missing: string[] } {
  const missing = new Set<string>();
  const text = tidy(
    template.replace(PLACEHOLDER, (_, key: string, fallback?: string) => {
      const value = (Object.hasOwn(values, key) && values[key]?.trim()) || fallback?.trim();
      if (!value) missing.add(key);
      return value ?? "";
    }),
  );
  if (readPlaceholders(template).broken) missing.add("unknown");
  return missing.size > 0 || !text ? { text: null, missing: [...missing] } : { text, missing: null };
}

/** How many SMS a text is charged as, counted the way Notify Africa does. */
export function smsParts(text: string): number {
  const [one, joined] = /^[\x00-\x7F]*$/.test(text) ? [160, 153] : [70, 67];
  return text.length <= one ? 1 : Math.ceil(text.length / joined);
}
