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
  language: "SW" | "EN";
  cancelled: string;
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
} as const satisfies Partial<Record<keyof DetailValues, number>>;
