import { EMAIL_ERROR, normalizeEmail } from "@/lib/email";
import { AMOUNT_ERROR, parseAmount } from "@/lib/money";
import { PHONE_ERROR, normalizePhone } from "@/lib/phone";

export type ContributorValues = { name: string; phone: string; email: string; pledge: string };

/** Why someone needs one of the two: nothing else could connect them to a pledge later. */
export const UNREACHABLE_ERROR = "Enter a phone number, or what they pledged.";

/**
 * Checks a contributor as typed, in the form or in an imported list. A blank
 * phone, email or pledge is allowed. `data` is null if anything is wrong.
 */
export function checkContributor(values: ContributorValues) {
  const fieldErrors: Partial<ContributorValues> = {};

  if (values.name.length < 2 || values.name.length > 80) {
    fieldErrors.name = "Enter a name between 2 and 80 characters.";
  }
  const phone = values.phone ? normalizePhone(values.phone) : null;
  if (values.phone && !phone) fieldErrors.phone = PHONE_ERROR;
  const email = values.email ? normalizeEmail(values.email) : null;
  if (values.email && !email) fieldErrors.email = EMAIL_ERROR;
  const pledgeAmount = values.pledge ? parseAmount(values.pledge) : 0;
  if (pledgeAmount === null) fieldErrors.pledge = AMOUNT_ERROR;

  if (Object.keys(fieldErrors).length > 0 || pledgeAmount === null) return { fieldErrors, data: null };
  return { fieldErrors, data: { name: values.name, phone, email, pledgeAmount } };
}
