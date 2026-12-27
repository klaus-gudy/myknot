import { getCountryCallingCode, parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";

// Numbers typed without a "+" prefix (e.g. "0712 345 678") are read as local
// numbers of this country.
const DEFAULT_COUNTRY = (process.env.DEFAULT_PHONE_COUNTRY ?? "TZ") as CountryCode;

/**
 * Normalizes a phone number to E.164 (e.g. "+255712345678"), or returns null
 * if it is not a valid number. "0712…", "712…", "255712…", "+255712…" and
 * "00255712…" are all the same number. Always store and compare phones in this
 * form, and show them with `formatPhone`.
 */
export function normalizePhone(input: string): string | null {
  // "00" is how many phones dial the "+" of a country code.
  const parsed = parsePhoneNumberFromString(input.trim().replace(/^00(?=[1-9])/, "+"), DEFAULT_COUNTRY);
  if (!parsed || !parsed.isValid()) return null;
  return parsed.number;
}

/**
 * Shows a stored number the way people here type it: "0712 345 678". Numbers
 * from other countries keep their code: "+254 712 345678". Call it on the
 * server, so the browser doesn't have to download the number rules.
 */
export function formatPhone(phone: string): string {
  const parsed = parsePhoneNumberFromString(phone);
  if (!parsed) return phone;
  const isLocal = parsed.countryCallingCode === getCountryCallingCode(DEFAULT_COUNTRY);
  return isLocal ? parsed.formatNational() : parsed.formatInternational();
}

export const PHONE_ERROR = "Enter a number like 0712 345 678 or +255 712 345 678.";
