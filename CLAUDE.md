@AGENTS.md

# myknot

Event planning for committees: one event, its members and roles, and the money behind it. Next.js App Router, Prisma, Postgres, shadcn components on Base UI, Tailwind.

## Commands

- `npm run db:up` starts Postgres on port 5450. If it fails after a Docker restart, use `npm run db:recreate`; data is kept.
- `npm run dev` serves http://localhost:4100.
- `npm run preview` builds the app and serves the real thing at http://localhost:4200, beside `npm run dev` and on the same database. Use it to judge speed. Run it again to see new code.
- `npm run db:migrate -- --name <change>` creates and applies a migration. Run `npx prisma generate` afterwards.
- `npm run db:demo` adds "Demo Wedding", a large made-up event, to the local database. Its accounts and password are at the top of `scripts/seed-demo.ts`. Add `-- --reset` to replace it with a fresh one.
- `npm run sms` sends waiting SMS and email, and adds the automatic ones that depend on a date, beside the app. It only pretends until `.env` says otherwise. `npm run sms:allow -- <slug> <number>` and `npm run email:allow -- <slug> <number>` let an event send some; events start with 0.
- `npm run check` runs types, lint and tests. Run it before every commit; the database container must be up.
- `npm test` runs only the tests, on a separate `myknot_test` database that it creates and empties. Helpers are in `tests/helpers.ts`.

## Where things are written down

Read the file that answers the question; don't load them all.

- `docs/roadmap.md`: phases, and what is being worked on now. Start here when asked "where are we?" or "what's next?".
- `docs/product.md`: who it is for, the terms we use, what is out of scope.
- `docs/architecture.md`: tenancy, access checks, sessions, invitations.
- `docs/decisions.md`: choices already made and why. Check it before proposing a different approach.
- `docs/refinement.md`: what the requirements document asks for and is still missing. Only ticked lines are built.
- `docs/tickets/`: one file per feature, with its analysis, slices and status.

## How work happens

1. A new feature starts with `/analyze-ticket`. It writes the ticket, takes the recommended answer to each open decision, and goes on to build without waiting for approval.
2. `/build-slice` builds the slices one after another, checking and committing each, and reports once at the end.
3. `/close-phase` reviews finished work and updates the roadmap.

Small fixes (a typo, one obvious bug) skip the ticket.

## Rules that always apply

- Every read and write of event data is limited to one `eventId`, from an event the user was checked to be a member of.
- Hiding a button is not access control. The server checks the permission too.
- Phone numbers are stored and compared only after `normalizePhone`.
- Never log, or store unhashed, a password, session token or invite token.
