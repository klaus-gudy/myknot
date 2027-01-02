import { normalizeEmail } from "@/lib/email";
import { onlyToAddresses, pretendMailer, smtpMailer, type Mailer } from "@/lib/messages/mailer";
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

/**
 * What sends email. Without SMTP_HOST nothing real is sent, and outside
 * production only EMAIL_TEST_ADDRESSES get any, like with SMS.
 */
export function emailSender(env: Env = process.env): Mailer {
  if (!env.SMTP_HOST) return pretendMailer;
  const address = normalizeEmail(env.EMAIL_FROM ?? "");
  const port = Number(env.SMTP_PORT || 587);
  if (!env.SMTP_USER || !env.SMTP_PASSWORD) throw new Error("Set SMTP_USER and SMTP_PASSWORD in .env first.");
  if (!address) throw new Error("EMAIL_FROM has to be an email address.");
  if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Error("SMTP_PORT has to be a number, like 587.");
  const mailer = smtpMailer({ host: env.SMTP_HOST, port, user: env.SMTP_USER, password: env.SMTP_PASSWORD, address });
  if (env.NODE_ENV === "production") return mailer;

  const addresses = (env.EMAIL_TEST_ADDRESSES ?? "").split(",").filter((typed) => typed.trim()).map(normalizeEmail);
  if (addresses.includes(null)) throw new Error("EMAIL_TEST_ADDRESSES has an address that isn't valid.");
  return onlyToAddresses(addresses as string[], mailer);
}

/** Where guests can open pledge links, or null while myknot is only on someone's own computer. */
export function publicAddress(env: Env = process.env): string | null {
  if (!env.APP_URL) return null;
  const url = new URL(env.APP_URL);
  return url.protocol === "https:" && !/^(localhost|127\.|\[::1\])/.test(url.hostname) ? url.origin : null;
}
