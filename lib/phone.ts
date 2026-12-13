import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";

// Numbers typed without a "+" prefix (e.g. "0712 345 678") are read as local
// numbers of this country.
const DEFAULT_COUNTRY = (process.env.DEFAULT_PHONE_COUNTRY ?? "TZ") as CountryCode;

/**
 * Normalizes a phone number to E.164 (e.g. "+255712345678"), or returns null
 * if it is not a valid number. Always store and compare phones in this form.
 */
export function normalizePhone(input: string): string | null {
  const parsed = parsePhoneNumberFromString(input.trim(), DEFAULT_COUNTRY);
  if (!parsed || !parsed.isValid()) return null;
  return parsed.number;
}
