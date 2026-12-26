# Roadmap

**Now:** Phase 1, slices 1 and 2 of 3 are done. Next: `/build-slice 002 3`. The contributors ticket (phase 2) is approved and waits for phase 1.

Status words: `planned`, `in progress`, `done`. A phase is done only when every line under "Done when" has been checked in the running app or by a test. The order after phase 2 is a proposal.

## Phase 0: Foundation (done)

Accounts, events, default roles, invitations, dashboard and committee pages.

Not checked on 2026-12-26: login with an existing account.

## Phase 1: Safety net (in progress)

Outcome: a broken access check is caught before it is committed.

Ticket: [002-safety-net](tickets/002-safety-net.md).

Done when:
- [x] `npm test` runs against a test database, never the development one
- [x] Tests cover `can` and `canAssignRole`
- [x] A test shows a non-member cannot load an event
- [ ] Tests cover expired, revoked, reused and wrong-number invites

## Phase 2: Contributors (planned)

Outcome: the committee can list who is supporting the event and what each person pledged.

Ticket: [001-contributors](tickets/001-contributors.md). Its acceptance checks are the finish line.

## Phase 3: Payments (planned)

Outcome: the treasurer records money received, and balances are correct.

## Phase 4: Budget (planned)

Outcome: the committee compares planned and actual spending.

## Phase 5: Tasks (planned)

Outcome: committee work has an owner and a due date.

## Phase 6: Launch (planned)

Outcome: real events can use it safely. Includes phone verification by code (OTP), password reset, event settings, role editing, login rate limiting, backups and deployment.

## Unscheduled

- Upgrading to Prisma 8, which also clears the current `npm audit` warnings.
- Members leaving, being removed, or changing role. The data model supports this; there is no screen.
- Transferring ownership of an event.
