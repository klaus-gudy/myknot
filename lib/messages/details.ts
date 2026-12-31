import type { EventStatus } from "@/lib/generated/prisma/client";

/** How people can pay. */
export const PAYMENT_WAYS = ["M-Pesa", "Mixx by Yas", "Airtel Money", "HaloPesa", "Bank", "Cash", "Cheque"] as const;

/** The wedding details as typed in the form. Short, as they go into an SMS. */
export type DetailValues = {
  brideName: string;
  groomName: string;
  weddingDate: string;
  weddingTime: string;
  venue: string;
  committeeName: string;
  contributionDeadline: string;
  target: string;
  paymentInstructions: string;
  paymentPhone: string;
  bankDetails: string;
  location: string;
  description: string;
  contactName: string;
  contactPhone: string;
  /** Joined with ", ". */
  paymentWays: string;
  language: "SW" | "EN";
  status: EventStatus;
};

export const DETAIL_LIMITS = {
  brideName: 60,
  groomName: 60,
  weddingTime: 30,
  venue: 80,
  committeeName: 60,
  paymentInstructions: 200,
  paymentPhone: 30,
  bankDetails: 100,
  location: 200,
  description: 500,
  contactName: 60,
} as const satisfies Partial<Record<keyof DetailValues, number>>;
