import { createHash, randomBytes } from "node:crypto";

// Secret tokens (session cookies, invite links) are random; the database keeps
// only their SHA-256 hash, so a database leak exposes no usable token.

export function generateToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Cheap shape check before touching the database with an untrusted token. */
export function isWellFormedToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(token);
}
