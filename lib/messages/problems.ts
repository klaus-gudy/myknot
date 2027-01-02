/** Why a message was not sent, as stored in Message.problem, and what the member reads. */
export const PROBLEMS = {
  number: "The number can't receive SMS",
  address: "There is no email address that works",
  account: "The account that sends has a problem",
  delivery: "It didn't reach them",
  outdated: "It no longer applied to them",
  missing: "Something the text needs is missing",
  no_sms_left: "The event had no SMS left",
  no_email_left: "The event had no emails left",
  turned_off: "The message was turned off",
  event_cancelled: "The wedding was closed, postponed or cancelled",
  no_reminders: "They don't want messages",
  inactive: "They are no longer active",
  not_allowed: "The member may no longer send to them",
  test_only: "Only test numbers and addresses get messages here",
} as const;

export type Problem = keyof typeof PROBLEMS;
