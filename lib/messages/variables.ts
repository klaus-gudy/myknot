import type { MessageLanguage } from "@/lib/generated/prisma/client";

export const VARIABLE_GROUPS = [
  "Contributor",
  "Wedding",
  "Pledge",
  "Payment",
  "Fundraising progress",
  "Payment instructions",
  "Platform",
] as const;
export type VariableGroup = (typeof VARIABLE_GROUPS)[number];

export type VariableType = "text" | "amount" | "date" | "percent" | "number" | "link";

export type Variable = {
  key: string;
  label: string;
  description: string;
  group: VariableGroup;
  type: VariableType;
  /** Shown in previews and test messages: the same for both languages, or one for each. */
  example: string | Record<MessageLanguage, string>;
  /** Why it can't be used yet. The template is refused then. */
  needs?: string;
  /** Filled in under Wedding details, so it can be missing for everyone at once. */
  detail?: true;
};

const v = (
  group: VariableGroup,
  key: string,
  type: VariableType,
  label: string,
  description: string,
  example: Variable["example"],
  more: Pick<Variable, "needs" | "detail"> = {},
): Variable => ({ key, label, description, group, type, example, ...more });

const both = (SW: string, EN: string) => ({ SW, EN });
const detail = { detail: true } as const;
const NO_REFERENCES = { needs: "myknot doesn't give people, pledges or payments a reference." };
const NO_METHOD = { needs: "myknot records only the amount of a payment." };

/**
 * Every variable a text can use. To add one: put it here, and its value in
 * values.ts, where TypeScript asks for it. The template engine doesn't change.
 */
export const VARIABLES = [
  v("Contributor", "guest", "text", "Name", "The person's name, as the committee wrote it", "Baraka Mushi"),
  v("Contributor", "guest_full_name", "text", "Full name", "The same as their name: myknot keeps one name", "Baraka Mushi"),
  v("Contributor", "guest_phone", "text", "Phone", "Their phone number", "0712 345 678"),
  v("Contributor", "guest_email", "text", "Email", "Their email address", "baraka@example.com", { needs: "myknot doesn't keep people's email." }),
  v("Contributor", "contributor_group", "text", "Group", "Their family or group", "Familia ya Mushi", { needs: "myknot has no groups of people yet." }),
  v("Contributor", "contributor_reference", "text", "Reference", "Their reference", "C-1024", NO_REFERENCES),
  v("Contributor", "preferred_language", "text", "Language", "The language they are written to in", both("Kiswahili", "English")),

  v("Wedding", "wedding_name", "text", "Wedding name", "The name of this event", both("Harusi ya Asha na Juma", "Asha and Juma's Wedding")),
  v("Wedding", "bride_name", "text", "Bride", "The bride's name", "Asha", detail),
  v("Wedding", "groom_name", "text", "Groom", "The groom's name", "Juma", detail),
  v("Wedding", "wedding_date", "date", "Wedding date", "The day of the wedding", both("12 Juni 2027", "12 June 2027"), detail),
  v("Wedding", "wedding_time", "text", "Wedding time", "When it starts, as typed", "14:00", detail),
  v("Wedding", "wedding_venue", "text", "Place", "Where it is", "Mlimani City Hall", detail),
  v("Wedding", "wedding_location", "text", "Where the place is", "The street, or a link to a map", "Sam Nujoma Road", detail),
  v("Wedding", "wedding_contact", "text", "Contact person", "Whom to call about the wedding, with their phone", "Neema 0713 222 333", detail),
  v("Wedding", "contribution_deadline", "date", "Contribution deadline", "The last day to contribute", both("30 Mei 2027", "30 May 2027"), detail),
  v("Wedding", "committee_name", "text", "Committee name", "What the committee calls itself", both("Kamati ya Harusi", "Wedding Committee"), detail),
  v("Wedding", "organizer_name", "text", "Organizer", "The owner of this event", "Amina Mushi"),
  v("Wedding", "organizer_phone", "text", "Organizer's phone", "The owner's phone number", "0700 111 222"),

  v("Pledge", "pledged_amount", "amount", "Pledged", "What they promised", "TZS 100,000"),
  v("Pledge", "paid_amount", "amount", "Paid", "What they have paid so far", "TZS 60,000"),
  v("Pledge", "outstanding_balance", "amount", "Balance", "What they still owe", "TZS 40,000"),
  v("Pledge", "pledge_due_date", "date", "Due date", "The contribution deadline, which is the same for everyone", both("30 Mei 2027", "30 May 2027"), detail),
  v("Pledge", "pledge_status", "text", "Pledge status", "Not paid, partly paid or paid", both("imelipwa kiasi", "partly paid")),
  v("Pledge", "pledge_reference", "text", "Pledge reference", "The pledge's reference", "P-1024", NO_REFERENCES),
  v("Pledge", "pledge_completion_percentage", "percent", "Share paid", "How much of the pledge is paid", "60%"),
  v("Pledge", "total_contributions", "amount", "All they gave", "Everything they paid, together", "TZS 60,000"),
  v("Pledge", "remaining_balance", "amount", "Remaining balance", "The same as the balance", "TZS 40,000"),

  v("Payment", "contribution_amount", "amount", "Payment", "The amount of this payment", "TZS 20,000"),
  v("Payment", "payment_date", "date", "Payment date", "The day it was recorded", both("3 Aprili 2027", "3 April 2027")),
  v("Payment", "payment_method", "text", "Payment method", "How they paid", "M-Pesa", NO_METHOD),
  v("Payment", "transaction_reference", "text", "Transaction reference", "The reference from the bank or phone company", "9GH4K2", NO_METHOD),
  v("Payment", "payment_status", "text", "Payment status", "Received or voided", both("imepokelewa", "received")),
  v("Payment", "payment_reference", "text", "Payment reference", "The payment's reference", "PAY-1024", NO_REFERENCES),

  v("Fundraising progress", "fundraising_target", "amount", "Goal", "What the wedding needs in all", "TZS 20,000,000", detail),
  v("Fundraising progress", "total_amount_pledged", "amount", "Total pledged", "What everyone promised", "TZS 15,000,000"),
  v("Fundraising progress", "total_amount_collected", "amount", "Total collected", "What everyone paid", "TZS 10,000,000"),
  v("Fundraising progress", "total_outstanding", "amount", "Total outstanding", "What everyone still owes", "TZS 5,000,000"),
  v("Fundraising progress", "progress_percentage", "percent", "Share of the goal", "How much of the goal is collected", "50%", detail),
  v("Fundraising progress", "total_contributors", "number", "Contributors", "How many people pledged or paid", "120"),
  v("Fundraising progress", "days_remaining", "number", "Days left", "Days until the contribution deadline", "7", detail),
  v("Fundraising progress", "days_overdue", "number", "Days late", "Days since the contribution deadline", "3", detail),

  v("Payment instructions", "payment_instructions", "text", "How to pay", "The payment instructions", "Lipa Namba 123456", detail),
  v("Payment instructions", "payment_phone_number", "text", "Payment number", "The number money is sent to", "0755 123 456", detail),
  v("Payment instructions", "bank_account_details", "text", "Bank account", "The bank account", "CRDB 0150 123 456", detail),
  v("Payment instructions", "payment_ways", "text", "Ways to pay", "The ways to pay that are ticked", "M-Pesa, Bank", detail),
  v("Payment instructions", "contribution_link", "link", "Pledge link", "The collector's pledge link, once guests can open it", "https://myknot.example/p/abc"),
  v("Payment instructions", "wedding_invitation_link", "link", "Invitation link", "A page about the wedding", "https://myknot.example/w/abc", { needs: "myknot has no wedding invitation page yet." }),
  v("Payment instructions", "committee_contact", "text", "Whom to call", "The name and phone of the member who collects from them", "Neema 0713 222 333"),
  v("Payment instructions", "how_to_pledge", "text", "How to pledge", "The pledge link, or the member's phone number until there is one", both("Nipigie: 0713 222 333", "Call me: 0713 222 333")),
  v("Payment instructions", "collector_name", "text", "Collector", "The member who collects from them", "Neema"),

  v("Platform", "current_date", "date", "Today", "The day it is sent", both("1 Mei 2027", "1 May 2027")),
  v("Platform", "current_time", "text", "Time", "The time it is sent", "10:30"),
  v("Platform", "platform_name", "text", "myknot", "The name of this app", "myknot"),
];

const BY_KEY = new Map(VARIABLES.map((variable) => [variable.key, variable]));
export const findVariable = (key: string) => BY_KEY.get(key);

export const exampleOf = ({ example }: Variable, language: MessageLanguage) =>
  typeof example === "string" ? example : example[language];

/** The values used in previews and test messages. */
export const exampleValues = (language: MessageLanguage): Record<string, string | null> =>
  Object.fromEntries(VARIABLES.map((variable) => [variable.key, exampleOf(variable, language)]));
