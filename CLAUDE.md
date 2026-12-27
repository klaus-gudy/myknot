@AGENTS.md

# myknot

Event planning for committees: one event, its members and roles, and (planned) the money and tasks behind it. Next.js App Router, Prisma, Postgres, shadcn components on Base UI, Tailwind.

## Commands

- `npm run db:up` starts Postgres on port 5450. If it fails after a Docker restart, use `npm run db:recreate`; data is kept.
- `npm run dev` serves http://localhost:4100.
- `npm run preview` builds the app and serves the real thing at http://localhost:4200, beside `npm run dev` and on the same database. Use it to judge speed. Run it again to see new code.
- `npm run db:migrate -- --name <change>` creates and applies a migration. Run `npx prisma generate` afterwards.
- `npm run db:demo` adds "Demo Wedding", a large made-up event, to the local database. Its accounts and password are at the top of `scripts/seed-demo.ts`. Add `-- --reset` to replace it with a fresh one.
- `npm run check` runs types, lint and tests. Run it before every commit; the database container must be up.
- `npm test` runs only the tests, on a separate `myknot_test` database that it creates and empties. Helpers are in `tests/helpers.ts`.

## Where things are written down

Read the file that answers the question; don't load them all.

- `docs/roadmap.md`: phases, and what is being worked on now. Start here when asked "where are we?" or "what's next?".
- `docs/product.md`: who it is for, the terms we use, what is out of scope.
- `docs/architecture.md`: tenancy, access checks, sessions, invitations.
- `docs/decisions.md`: choices already made and why. Check it before proposing a different approach.
- `docs/tickets/`: one file per feature, with its analysis, slices and status.

## How work happens

1. A new feature starts with `/analyze-ticket`. No code until the user approves the ticket.
2. `/build-slice` builds one approved slice, checks it and commits it.
3. `/close-phase` reviews finished work and updates the roadmap.

Small fixes (a typo, one obvious bug) skip the ticket.

## Rules that always apply

- Every read and write of event data is limited to one `eventId`, from an event the user was checked to be a member of.
- Hiding a button is not access control. The server checks the permission too.
- Phone numbers are stored and compared only after `normalizePhone`.
- Never log, or store unhashed, a password, session token or invite token.
