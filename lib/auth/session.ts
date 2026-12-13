import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { SESSION_COOKIE } from "@/lib/auth/constants";
import { prisma } from "@/lib/prisma";

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

// The cookie holds a random token; the database holds only its SHA-256 hash,
// so a database leak does not expose usable session tokens.
function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Creates a session for the user and sets the cookie. Call from Server Actions only. */
export async function createSession(userId: string, activeEventId?: string | null) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await prisma.session.create({
    data: { userId, tokenHash: hashToken(token), expiresAt, activeEventId: activeEventId ?? null },
  });

  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

/** Returns the current session with its user, or null if missing or expired. */
export async function getSession() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: { select: { id: true, name: true, phone: true } } },
  });
  if (!session || session.expiresAt < new Date()) return null;
  return session;
}

export async function setActiveEvent(sessionId: string, eventId: string) {
  await prisma.session.update({ where: { id: sessionId }, data: { activeEventId: eventId } });
}

/** Deletes the current session and clears the cookie. Call from Server Actions only. */
export async function destroySession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (token) {
    await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  }
  cookieStore.delete(SESSION_COOKIE);
}
