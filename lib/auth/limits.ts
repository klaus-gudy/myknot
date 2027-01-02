import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";

// Counts what anyone can do without logging in, so that a program can't do it
// over and over. Each time is a row in Attempt, kept for a day.

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** How often, and within which time. An internet address gets more, as many phones and families share one. */
export const LIMITS = {
  loginByPhone: { most: 10, within: 15 * MINUTE },
  loginByAddress: { most: 100, within: 15 * MINUTE },
  codeByPhone: { most: 1, within: MINUTE },
  codeByPhoneDaily: { most: 5, within: DAY },
  codeByAddress: { most: 20, within: 60 * MINUTE },
  /** Each code costs an SMS. */
  codesInAll: { most: 200, within: 60 * MINUTE },
  pledgeByAddress: { most: 30, within: 60 * MINUTE },
} as const;
type Limit = keyof typeof LIMITS;

/** Phones and internet addresses are not kept as they are. */
const keyOf = (limit: Limit, who: string) => createHash("sha256").update(`${limit}:${who}`).digest("hex");

/**
 * The internet address of whoever is asking. Visitors can write into this header
 * themselves, so only the last one counts: the nearest server added it.
 */
export async function visitorAddress(): Promise<string> {
  return (await headers()).get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
}

/**
 * Counts one more attempt for each of these, or for none if one is used up. Then
 * `wait` says for how many minutes. Attempts at the same moment wait for each other.
 */
export async function takeAttempt(asked: Partial<Record<Limit, string>>, now = new Date()) {
  const wanted = (Object.entries(asked) as [Limit, string][])
    .map(([limit, who]) => ({ ...LIMITS[limit], key: keyOf(limit, who) }))
    // Always in the same order, so that two can't wait for each other forever.
    .sort((a, b) => (a.key < b.key ? -1 : 1));
  return prisma.$transaction(async (tx) => {
    for (const { key } of wanted) await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))::text`;
    let wait = 0;
    for (const { key, most, within } of wanted) {
      const last = await tx.attempt.findMany({
        where: { key, createdAt: { gt: new Date(now.getTime() - within) } },
        orderBy: { createdAt: "desc" },
        take: most,
        select: { createdAt: true },
      });
      if (last.length === most) wait = Math.max(wait, last[most - 1].createdAt.getTime() + within - now.getTime());
    }
    if (wait > 0) return { wait: Math.ceil(wait / MINUTE) };
    const taken = await tx.attempt.createManyAndReturn({
      data: wanted.map(({ key }) => ({ key, createdAt: now })),
      select: { id: true },
    });
    return { wait: 0, ids: taken.map(({ id }) => id) };
  });
}

/** Takes back attempts that turned out fine. */
export const giveBack = (ids: string[] = []) => prisma.attempt.deleteMany({ where: { id: { in: ids } } });

/** Forgets what was counted for one phone or address. */
export const forgetAttempts = (limit: Limit, who: string) => prisma.attempt.deleteMany({ where: { key: keyOf(limit, who) } });

/** "5 minutes", for how long someone has to wait. */
export function waitText(minutes: number) {
  if (minutes >= 120) return `${Math.ceil(minutes / 60)} hours`;
  return minutes === 1 ? "1 minute" : `${minutes} minutes`;
}

/** Deletes what is no longer needed. The sender beside the app calls it every hour. */
export async function forgetOld(now = new Date()) {
  const old = { createdAt: { lt: new Date(now.getTime() - DAY) } };
  await prisma.attempt.deleteMany({ where: old });
  await prisma.loginCode.deleteMany({ where: old });
}
