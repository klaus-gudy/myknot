import { notifyAfrica, onlyTo, pretendProvider, type SmsProvider } from "@/lib/messages/provider";
import { normalizePhone } from "@/lib/phone";

type Env = Record<string, string | undefined>;

/**
 * The provider the settings ask for. Without SMS_PROVIDER nothing real is sent.
 * Outside production only SMS_TEST_NUMBERS get SMS: development databases hold
 * made-up numbers that may belong to someone.
 */
export function smsProvider(env: Env = process.env): SmsProvider {
  if (!env.SMS_PROVIDER || env.SMS_PROVIDER === "pretend") return pretendProvider;
  if (env.SMS_PROVIDER !== "notify_africa") throw new Error(`Unknown SMS_PROVIDER "${env.SMS_PROVIDER}"`);

  const key = env.NOTIFY_SMS_API_KEY;
  const sender = env.NOTIFY_SMS_SENDER_ID;
  if (!key || !sender) throw new Error("Set NOTIFY_SMS_API_KEY and NOTIFY_SMS_SENDER_ID in .env first.");
  const provider = notifyAfrica({ key, sender, baseUrl: env.NOTIFY_API_BASE_URL || "https://api.notify.africa" });
  if (env.NODE_ENV === "production") return provider;

  const typed = (env.SMS_TEST_NUMBERS ?? "").split(",").filter((phone) => phone.trim());
  const phones = typed.map(normalizePhone);
  if (phones.includes(null)) throw new Error("SMS_TEST_NUMBERS has a number that isn't valid.");
  return onlyTo(phones as string[], provider);
}

/** Where guests can open pledge links, or null while myknot is only on someone's own computer. */
export function publicAddress(env: Env = process.env): string | null {
  if (!env.APP_URL) return null;
  const url = new URL(env.APP_URL);
  return url.protocol === "https:" && !/^(localhost|127\.|\[::1\])/.test(url.hostname) ? url.origin : null;
}
