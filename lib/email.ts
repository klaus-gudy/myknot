export const EMAIL_ERROR = "Enter an email address like jina@example.com.";

/** An address in small letters, or null if it isn't one. Only one person and nothing that could end up in a mail's headers. */
export function normalizeEmail(typed: string): string | null {
  const email = typed.trim().toLowerCase();
  const isAddress = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(email);
  return isAddress && email.length <= 254 ? email : null;
}
