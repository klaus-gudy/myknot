"use server";

import { redirect } from "next/navigation";
import { getSession, setActiveEvent } from "@/lib/auth/session";
import { createEventWithOwner } from "@/lib/events";

export type CreateEventState = { error?: string; name?: string } | undefined;

export async function createEvent(
  _state: CreateEventState,
  formData: FormData,
): Promise<CreateEventState> {
  // Re-read the session here: a Server Action must authorize itself.
  const session = await getSession();
  if (!session) redirect("/login");

  const name = String(formData.get("name") ?? "").trim();
  if (name.length < 2 || name.length > 80) {
    return { error: "Give your event a name between 2 and 80 characters.", name };
  }

  const event = await createEventWithOwner(session.userId, name);
  await setActiveEvent(session.id, event.id);

  redirect(`/e/${event.slug}`);
}
