import type { SmsNote } from "@/lib/messages/status"

/** A few words on someone's last SMS, under their name. */
export function SmsNoteLine({ note }: { note?: SmsNote | null }) {
  if (!note) return null
  return <p className={`text-xs font-normal ${note.failed ? "text-destructive" : "text-muted-foreground"}`}>{note.text}</p>
}
