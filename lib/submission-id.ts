/**
 * An id for one opened form, so sending it twice saves once. Browsers offer
 * `crypto.randomUUID` only over HTTPS or on localhost. This also works on a
 * phone that visits a plain `http://` address.
 */
export function newSubmissionId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
