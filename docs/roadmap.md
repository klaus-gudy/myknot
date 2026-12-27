# Roadmap

**Now:** Phase 3 is done. Next is phase 4, which needs a ticket: `/analyze-ticket phase 4 budget`.

Status words: `planned`, `in progress`, `done`. A phase is done only when every line under "Done when" has been checked in the running app or by a test. The order after phase 2 is a proposal.

## Phase 0: Foundation (done)

Accounts, events, default roles, invitations, dashboard and committee pages.

Login with an existing account was checked on 2026-12-27.

## Phase 1: Safety net (done)

Outcome: a broken access check is caught before it is committed.

Ticket: [002-safety-net](tickets/002-safety-net.md).

Done when:
- [x] `npm test` runs against a test database, never the development one
- [x] Tests cover `can` and `canAssignRole`
- [x] A test shows a non-member cannot load an event
- [x] Tests cover expired, revoked, reused and wrong-number invites

## Phase 2: Contributors (done)

Outcome: the committee can list who is supporting the event and what each person pledged.

Ticket: [001-contributors](tickets/001-contributors.md). Its acceptance checks are the finish line.

## Phase 3: Payments (done)

Outcome: the treasurer records money received, and balances are correct. Must also stop anyone deleting a contributor who has paid.

Ticket: [003-payments](tickets/003-payments.md). Its acceptance checks are the finish line.

## Phase 4: Budget (planned)

Outcome: the committee compares planned and actual spending.

## Phase 5: Tasks (planned)

Outcome: committee work has an owner and a due date.

## Phase 6: Launch (planned)

Outcome: real events can use it safely. Includes phone verification by code (OTP), password reset, event settings, role editing, login rate limiting, backups and deployment.

## Unscheduled

- Upgrading to Prisma 8, which also clears the current `npm audit` warnings.
- Members leaving, being removed, or changing role. The data model supports this; there is no screen. When building it, also fix `app/page.tsx`: someone who loses access to their active event is sent to onboarding even if they belong to other events.
- Transferring ownership of an event.
- The dashboard step "Invite your committee" is shown and linked for members who cannot invite. Hide it for them.
- `npm run dev` prints the arguments of server actions in the terminal. For accepting or declining an invite, that includes the invite token, which must never be logged. Passwords are not printed. Turn it off with `logging.serverFunctions` in `next.config.ts`.
- "Record payment" needs HTTPS or localhost, because it uses `crypto.randomUUID`. It won't open on a phone that visits a plain `http://` address.
- A friendlier "not found" page with a way back. Today it is the plain Next.js one.
