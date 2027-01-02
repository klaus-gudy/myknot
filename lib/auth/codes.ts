import { randomInt } from "node:crypto";
import { after } from "next/server";
import { takeAttempt, visitorAddress, waitText } from "@/lib/auth/limits";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import type { CodePurpose } from "@/lib/generated/prisma/client";
import { pretendProvider } from "@/lib/messages/provider";
import { canGetSms } from "@/lib/messages/queue";
import { smsProvider } from "@/lib/messages/settings";
import { prisma } from "@/lib/prisma";

// Codes sent by SMS, to prove that someone has the phone they typed. A code is
// never logged, and stored only as a hash.

const VALID_FOR = 10 * 60_000;
const TRIES = 5;

export const CODE_ERROR = "This code isn't right, or it is too old. Check the SMS or ask for a new one.";
const NOT_SENT = "The code couldn't be sent. Check the number, or try again later.";

/** `shown` is the code itself, only while developing and when no SMS went out. */
export type SentCode = { shown?: string } | { error: string };

/**
 * Makes a new code for a phone and sends it. The ones before stop working. With
 * `isWanted` the SMS goes out after the answer, and only if that says so: the
 * answer is then the same, and as fast, for every number.
 */
export async function sendCode(phone: string, purpose: CodePurpose, isWanted?: () => Promise<boolean>): Promise<SentCode> {
  if (!canGetSms(phone)) return { error: "Codes can only be sent to Tanzanian numbers. With another number, ask for an invite link." };
  const provider = smsProvider();
  const developing = process.env.NODE_ENV !== "production";
  if (provider === pretendProvider && !developing) return { error: "myknot can't send codes right now. Please try again later." };

  const { wait } = await takeAttempt({
    codeByPhone: phone,
    codeByPhoneDaily: phone,
    codeByAddress: await visitorAddress(),
    codesInAll: "",
  });
  if (wait > 0) return { error: `Too many codes were asked for. Wait ${waitText(wait)} and try again.` };

  const code = String(randomInt(1_000_000)).padStart(6, "0");
  await prisma.loginCode.create({
    data: { phone, purpose, codeHash: await hashPassword(code), expiresAt: new Date(Date.now() + VALID_FOR) },
  });
  const send = () => provider.send(phone, `${code} is your myknot code. Don't share it. / Namba yako ya myknot. Usimpe mtu.`);
  if (provider === pretendProvider) return { shown: code };
  if (isWanted) {
    after(async () => {
      if (await isWanted()) await send();
    });
    return {};
  }
  const sent = await send();
  if (sent.result === "sent" || sent.result === "unsure") return {};
  return developing && sent.problem === "test_only" ? { shown: code } : { error: NOT_SENT };
}

/** Whether this is the latest code for the phone and purpose. It then can't be used again. */
export async function spendCode(phone: string, purpose: CodePurpose, typed: string, now = new Date()): Promise<boolean> {
  const code = typed.replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return false;
  const latest = await prisma.loginCode.findFirst({ where: { phone, purpose }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] });
  if (!latest) return false;
  const usable = { id: latest.id, usedAt: null, expiresAt: { gt: now } };
  // Counted before it is checked, so many guesses at once don't get more tries.
  const tried = await prisma.loginCode.updateMany({ where: { ...usable, tries: { lt: TRIES } }, data: { tries: { increment: 1 } } });
  if (tried.count === 0 || !(await verifyPassword(code, latest.codeHash))) return false;
  return (await prisma.loginCode.updateMany({ where: usable, data: { usedAt: now } })).count === 1;
}
