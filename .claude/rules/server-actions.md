---
paths:
  - "app/actions/**/*.ts"
  - "app/e/**/*.tsx"
---

# Server action and event page rules

- An action is a public endpoint. It checks session, membership and permission itself, in that order. `requireInviter` in `app/actions/invitations.ts` is the pattern.
- Event pages call `getEventContext(slug)` first, then `can(...)` before loading restricted data. Don't load it and hide it.
- Treat all `FormData` and bound arguments as untrusted. Validate before writing. Check that an id is a string: a query object sent in its place would match other rows.
- Return expected mistakes as field errors together with the typed values. Throw for broken access.
- Call `revalidatePath` for each page whose data changed.
- Don't put `redirect` inside a `try` block; it works by throwing.
