"use client"

import { useTransition } from "react"
import { revokeInvitation } from "@/app/actions/invitations"
import { Button } from "@/components/ui/button"

export function RevokeInviteButton({ slug, invitationId }: { slug: string; invitationId: string }) {
  const [pending, startTransition] = useTransition()
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={pending}
      onClick={() => startTransition(() => revokeInvitation(slug, invitationId))}
    >
      {pending ? "Revoking…" : "Revoke"}
    </Button>
  )
}
