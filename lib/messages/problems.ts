/** Why an SMS was not sent, as stored in Message.problem, and what the member reads. */
export const PROBLEMS = {
  number: "The number can't receive SMS",
  account: "The SMS account has a problem",
  delivery: "It didn't reach the phone",
  not_a_guest: "They pledged or paid",
  no_reminders: "They don't want reminders",
  not_allowed: "The member may no longer send to them",
  test_only: "Only test numbers get SMS here",
} as const;

export type Problem = keyof typeof PROBLEMS;
