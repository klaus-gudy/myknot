/** One line describing an invitation: who invited you, to what, as what. */
export function InviteSummary({
  eventName,
  roleName,
  inviterName,
}: {
  eventName: string
  roleName?: string
  inviterName?: string | null
}) {
  return (
    <p className="rounded-lg bg-muted px-3 py-2.5 text-sm text-muted-foreground">
      {inviterName ? `${inviterName} invited you` : "You're invited"} to join{" "}
      <span className="font-medium text-foreground">{eventName}</span>
      {roleName && (
        <>
          {" "}as <span className="font-medium text-foreground">{roleName}</span>
        </>
      )}
      .
    </p>
  )
}
