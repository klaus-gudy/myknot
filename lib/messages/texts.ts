import type { MessageLanguage } from "@/lib/generated/prisma/client";

/** After the third, nobody is asked again. */
export const LAST_STEP = 3;

type Blanks = { name: string; member: string; event: string; how: string };

// Short on purpose: an SMS holds 160 characters, and a longer text costs two. A
// guest can't answer the sender's name, so each text ends with a link or a phone number.
const TEXTS: Record<MessageLanguage, ((b: Blanks) => string)[]> = {
  SW: [
    ({ name, member, event, how }) =>
      `Habari ${name}, ni ${member}. Tunaomba ahadi yako kwa ${event}, kiasi chochote. Unaweza kulipa baadaye. ${how}`,
    ({ name, member, event, how }) =>
      `Habari ${name}, ni ${member}. Nakukumbusha kwa upole kuhusu ${event}. Ahadi yoyote inasaidia. ${how}`,
    ({ name, member, event, how }) =>
      `Habari ${name}, ni ${member}. Tunakamilisha bajeti ya ${event}. Ukipenda kuchangia, tuambie. Kama haiwezekani, hakuna shida. ${how}`,
  ],
  EN: [
    ({ name, member, event, how }) =>
      `Hello ${name}, it's ${member}. Would you pledge for ${event}? Any amount helps, and you can pay later. ${how}`,
    ({ name, member, event, how }) =>
      `Hello ${name}, it's ${member}. A gentle reminder about ${event}. Any pledge helps us plan. ${how}`,
    ({ name, member, event, how }) =>
      `Hello ${name}, it's ${member}. We are closing the budget for ${event}. If you'd like to give, tell us. If not, that's fine. ${how}`,
  ],
};

const HOW = {
  SW: { link: "Ahidi hapa:", phone: "Nipigie:" },
  EN: { link: "Pledge here:", phone: "Call me:" },
};

/** Letters every phone and the cheapest kind of SMS can show: "Zoë’s" becomes "Zoe's". */
function plain(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[‘’ʼ`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

export function reminderText(
  step: number,
  language: MessageLanguage,
  about: { name: string; member: string; event: string; link: string | null; phone: string },
): string {
  const how = about.link ? `${HOW[language].link} ${about.link}` : `${HOW[language].phone} ${about.phone}`;
  return plain(TEXTS[language][step - 1]({ ...about, how }));
}

/** How many SMS the text is charged as, counted the way Notify Africa does. */
export function smsParts(text: string): number {
  const [one, joined] = /^[\x00-\x7F]*$/.test(text) ? [160, 153] : [70, 67];
  return text.length <= one ? 1 : Math.ceil(text.length / joined);
}
