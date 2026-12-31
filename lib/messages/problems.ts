/** Why an SMS was not sent, as stored in Message.problem, and what the member reads. */
export const PROBLEMS = {
  number: "The number can't receive SMS",
  account: "The SMS account has a problem",
  delivery: "It didn't reach the phone",
  outdated: "It no longer applied to them",
  missing: "Something the text needs is missing",
  no_sms_left: "The event had no SMS left",
  turned_off: "The message was turned off",
  event_cancelled: "The wedding was closed, postponed or cancelled",
  no_reminders: "They don't want messages",
  inactive: "They are no longer active",
  not_allowed: "The member may no longer send to them",
  test_only: "Only test numbers get SMS here",
} as const;

export type Problem = keyof typeof PROBLEMS;
