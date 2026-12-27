# Roadmap

**Now:** Phases 0 to 4b are done. Ticket [006](tickets/006-simpler-collecting.md) for phase 4c is being built. Ticket [007](tickets/007-roles-and-permissions.md) for phase 4d is a draft, waiting for the owner's approval. Budget comes after them.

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

## Phase 4: Collecting pledges (done)

Outcome: each member collects pledges from their own people through their own link, overseers see the whole picture, and permissions can be given to a role or to one person.

Ticket: [004-collecting-pledges](tickets/004-collecting-pledges.md). Its acceptance checks are the finish line. Supporters can only open the links after phase 7 puts myknot online.

## Phase 4b: Payments page (done)

Outcome: all payments are in one list, and pledges and payments lead to each other.

Ticket: [005-payments-page](tickets/005-payments-page.md). Its acceptance checks are the finish line. Added before Budget because the owner wants what exists finished first.

## Phase 4c: Simpler collecting (in progress)

Outcome: a pledge counts at once, a payment is one number, and each screen shows only what belongs there, quickly.

Ticket: [006-simpler-collecting](tickets/006-simpler-collecting.md). Its acceptance checks are the finish line. Comes from the owner trying the app with a lot of data.

## Phase 4d: Roles and permissions (planned)

Outcome: roles have their own page where permissions are added and removed, and a member can have several roles.

Ticket: [007-roles-and-permissions](tickets/007-roles-and-permissions.md). Its acceptance checks are the finish line. Built after 4c, because both change the Committee page.

## Phase 5: Budget (planned)

Outcome: the committee compares planned and actual spending.

## Phase 6: Tasks (planned)

Outcome: committee work has an owner and a due date.

## Phase 7: Launch (planned)

Outcome: real events can use it safely. Includes phone verification by code (OTP), password reset, event settings, creating and deleting roles, login rate limiting, limits per visitor on pledge links, backups and deployment.

## Unscheduled

- Upgrading to Prisma 8, which also clears the current `npm audit` warnings.
- Members leaving, being removed, or changing role. The data model supports this; there is no screen. When building it, also fix `app/page.tsx`: someone who loses access to their active event is sent to onboarding even if they belong to other events.
- Transferring ownership of an event.
- The dashboard step "Invite your committee" is shown and linked for members who cannot invite. Hide it for them.
- Invite links carry the token in the address. Before launch, make sure the production server or proxy does not write those addresses to its access logs.
- "Record payment" needs HTTPS or localhost, because it uses `crypto.randomUUID`. It won't open on a phone that visits a plain `http://` address.
- A friendlier "not found" page with a way back. Today it is the plain Next.js one.
