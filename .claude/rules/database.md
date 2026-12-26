---
paths:
  - "prisma/**"
  - "lib/**/*.ts"
---

# Database rules

- A new event-owned table has a required `eventId`, a cascade relation to `Event`, and an index starting with `eventId`.
- Filter by `eventId` as well as `id` when loading or changing an event's record. An id from the browser proves nothing about which event it belongs to.
- When a record points at another event-owned record, check that both belong to the same event.
- Writes that must succeed together go in one `prisma.$transaction`.
- To stop double submits, claim a row with a conditional `updateMany` and check `count`, as `acceptInvitation` does.
- Store money as a whole number, never a float.
- Never edit a migration that has been committed. Add a new one.
- Changing `DEFAULT_ROLES` or a permission key needs a data migration for existing events.
