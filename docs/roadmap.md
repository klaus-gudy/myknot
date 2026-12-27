# Roadmap

**Now:** Phase 3 is done. Phase 4 is in progress: slices 1 and 2 of ticket [004](tickets/004-collecting-pledges.md) are done. Next: `/build-slice 004 3`.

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

## Phase 4: Collecting pledges (in progress)

Outcome: each member collects pledges from their own people through their own link, overseers see the whole picture, and permissions can be given to a role or to one person.

Ticket: [004-collecting-pledges](tickets/004-collecting-pledges.md). Its acceptance checks are the finish line. Supporters can only open the links after phase 7 puts myknot online.

## Phase 5: Budget (planned)

Outcome: the committee compares planned and actual spending.

## Phase 6: Tasks (planned)

Outcome: committee work has an owner and a due date.

## Phase 7: Launch (planned)

Outcome: real events can use it safely. Includes phone verification by code (OTP), password reset, event settings, creating and deleting roles, login rate limiting, backups and deployment.

## Unscheduled

- Upgrading to Prisma 8, which also clears the current `npm audit` warnings.
- Members leaving, being removed, or changing role. The data model supports this; there is no screen. When building it, also fix `app/page.tsx`: someone who loses access to their active event is sent to onboarding even if they belong to other events.
- Transferring ownership of an event.
- The dashboard step "Invite your committee" is shown and linked for members who cannot invite. Hide it for them.
- Invite links carry the token in the address. Before launch, make sure the production server or proxy does not write those addresses to its access logs.
- "Record payment" needs HTTPS or localhost, because it uses `crypto.randomUUID`. It won't open on a phone that visits a plain `http://` address.
- A friendlier "not found" page with a way back. Today it is the plain Next.js one.
