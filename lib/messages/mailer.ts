import { randomUUID } from "node:crypto";
import { createTransport } from "nodemailer";
import type { SendResult } from "@/lib/messages/provider";

export type Email = {
  to: string;
  /** Shown as the sender, before the address. */
  from: string;
  subject: string;
  text: string;
};

/** What sends the email. Everything that is special to SMTP stays in this file. */
export type Mailer = { name: string; send(email: Email): Promise<SendResult> };

/** Sends nothing, and says it was sent. */
export const pretendMailer: Mailer = {
  name: "pretend (no real email)",
  send: async () => ({ result: "sent", id: `pretend-${randomUUID()}` }),
};

const TIMEOUT = 20_000;

type SmtpError = { code?: string; command?: string; responseCode?: number };

/** What a failed attempt means. Only what was certainly not taken may be tried again. */
export function readSmtpError({ code = "", command = "", responseCode = 0 }: SmtpError): SendResult {
  // The mail service answers 4xx for "not now" and 5xx for "never".
  if (command === "RCPT TO" && responseCode >= 500) return { result: "refused", problem: "address" };
  // Without an answer after the text went out, it may have been taken.
  if (command === "DATA" && responseCode === 0) return { result: "unsure" };
  if (command === "DATA" && responseCode >= 500) return { result: "refused", problem: "delivery" };
  // A connection that broke is reported the same before and after the text went out.
  if (!command || (command === "CONN" && responseCode === 0)) return { result: "unsure" };
  return later({ code, responseCode });
}

/** Never the answer itself: it could hold an address. */
const later = ({ code = "", responseCode }: SmtpError): SendResult => ({
  result: "later",
  problem: "account",
  detail: [code, responseCode].filter(Boolean).join(" ") || "unknown",
});

const CHECK_EVERY = 5 * 60_000;

type Smtp = { host: string; port: number; user: string; password: string; address: string };

/** Any mail service that offers SMTP. It always uses an encrypted connection. */
export function smtpMailer({ host, port, user, password, address }: Smtp): Mailer {
  const transport = createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: port !== 465,
    auth: { user, pass: password },
    connectionTimeout: TIMEOUT,
    greetingTimeout: TIMEOUT,
    socketTimeout: TIMEOUT,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  let checkedAt = 0;
  return {
    name: `email through ${host}`,
    async send({ to, from, subject, text }) {
      // Connects and logs in without sending, as then it is certain that nothing went out.
      try {
        if (Date.now() - checkedAt > CHECK_EVERY) await transport.verify();
        checkedAt = Date.now();
      } catch (error) {
        return later(error as SmtpError);
      }
      try {
        const { messageId } = await transport.sendMail({ from: { name: from, address }, to: { name: "", address: to }, subject, text });
        return { result: "sent", id: messageId };
      } catch (error) {
        return readSmtpError(error as SmtpError);
      }
    },
  };
}

/** Sends real email to these addresses only, so trying it out can't reach anyone else. */
export function onlyToAddresses(addresses: string[], mailer: Mailer): Mailer {
  return {
    name: `${mailer.name}, only to ${addresses.length} test ${addresses.length === 1 ? "address" : "addresses"}`,
    send: async (email) => (addresses.includes(email.to) ? mailer.send(email) : { result: "refused", problem: "test_only" }),
  };
}
