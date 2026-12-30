import { randomUUID } from "node:crypto";
import type { Problem } from "@/lib/messages/problems";

/** What happened to one SMS. Only `later` may be tried again: nothing was sent for certain. */
export type SendResult =
  | { result: "sent"; id: string }
  | { result: "refused"; problem: Problem }
  | { result: "later"; problem: Problem; detail: string }
  | { result: "unsure" };

export type Delivery = "delivered" | "failed" | "on its way";

/** The company that sends the SMS. Everything that is special to one stays in this file. */
export type SmsProvider = {
  name: string;
  /** `phone` is in E.164, like every stored phone. */
  send(phone: string, text: string): Promise<SendResult>;
  delivery(id: string): Promise<Delivery>;
};

/** Sends nothing, and says everything arrived. */
export const pretendProvider: SmsProvider = {
  name: "pretend (no real SMS)",
  send: async () => ({ result: "sent", id: `pretend-${randomUUID()}` }),
  delivery: async () => "delivered",
};

const TIMEOUT = 20_000;
/** The connection was never made, so the request can't have arrived. */
const NOT_CONNECTED = ["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "UND_ERR_CONNECT_TIMEOUT"];

/**
 * Notify Africa: https://docs.notify.africa/docs/api/sms/api-reference. It can't
 * recognise a request sent twice, so whenever the answer is missing or unclear the
 * SMS counts as "unsure" and is not sent again.
 */
export function notifyAfrica({ key, sender, baseUrl }: { key: string; sender: string; baseUrl: string }): SmsProvider {
  const call = (path: string, init?: RequestInit) =>
    fetch(`${baseUrl}/api/v1/api/messages/${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(TIMEOUT),
      redirect: "error",
    });

  return {
    name: "Notify Africa",
    async send(phone, text) {
      let response: Response;
      try {
        response = await call("send", {
          method: "POST",
          body: JSON.stringify({ phone_number: phone, message: text, sender_id: sender }),
        });
      } catch (error) {
        const code = (error as { cause?: { code?: string } }).cause?.code ?? "";
        return NOT_CONNECTED.includes(code) ? { result: "later", problem: "account", detail: code } : { result: "unsure" };
      }
      const body = await response.json().catch(() => null);
      if (response.ok) {
        const id = body?.data?.messageId;
        if (body?.data?.status === "FAILED") return { result: "refused", problem: "delivery" };
        return typeof id === "string" && id ? { result: "sent", id } : { result: "unsure" };
      }
      if (response.status >= 500 || response.status === 408) return { result: "unsure" };
      // Of the refusals only a wrong number is about this guest. The rest is the key, the sender name or the credits.
      const reason = JSON.stringify([body?.message, body?.error]);
      if (response.status === 400 && /phone|recipient|number|destination/i.test(reason)) {
        return { result: "refused", problem: "number" };
      }
      return { result: "later", problem: "account", detail: `HTTP ${response.status}` };
    },
    async delivery(id) {
      const response = await call(`status/${encodeURIComponent(id)}`);
      if (!response.ok) return "on its way";
      const status = (await response.json().catch(() => null))?.data?.status;
      return status === "DELIVERED" ? "delivered" : status === "FAILED" ? "failed" : "on its way";
    },
  };
}

/** Sends real SMS to these numbers only, so trying it out can't reach anyone else. */
export function onlyTo(phones: string[], provider: SmsProvider): SmsProvider {
  return {
    ...provider,
    name: `${provider.name}, only to ${phones.length} test ${phones.length === 1 ? "number" : "numbers"}`,
    send: async (phone, text) =>
      phones.includes(phone) ? provider.send(phone, text) : { result: "refused", problem: "test_only" },
  };
}
