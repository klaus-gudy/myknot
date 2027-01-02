# Roadmap

**Now:** Phases 0 to 4e are done. Phase 4f, importing from contacts, is built and waits for a try on real phones ([009](tickets/009-import-from-contacts.md)). Phase 4g, a page for guests (then called leads), is done ([010](tickets/010-people-not-pledged-yet.md)). Phase 4h, everyone sees only their own data, is done ([011](tickets/011-own-data-only.md)). Phase 4i, reminding guests to pledge: SMS is built and waits for a first real one ([013](tickets/013-messages-sent-by-myknot.md)); WhatsApp from the member's own phone is part of phase 4k. Phase 4j, message templates and automatic messages, is done ([014](tickets/014-message-templates.md)); a Swahili speaker still has to read the texts. Phase 5, Budget, is done ([015](tickets/015-budget.md)). Phase 4k, inviting guests to pledge, is built ([016](tickets/016-invite-guests-to-pledge.md)). Refinement, the 19 lines the owner ticked in [refinement.md](refinement.md), is built (tickets 017 to 024) and waits for the owner to try it; real SMS, email and login codes wait for accounts. Next is phase 7, Launch, which starts with `/analyze-ticket`. There is no phase 6: it was Tasks, which the owner dropped.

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

## Phase 4c: Simpler collecting (done)

Outcome: a pledge counts at once, a payment is one number, and each screen shows only what belongs there, quickly.

Ticket: [006-simpler-collecting](tickets/006-simpler-collecting.md). Its acceptance checks are the finish line. Comes from the owner trying the app with a lot of data.

## Phase 4d: Roles and permissions (done)

Outcome: roles have their own page where permissions are added and removed, and a member can have several roles.

Ticket: [007-roles-and-permissions](tickets/007-roles-and-permissions.md). Its acceptance checks are the finish line. Built after 4c, because both change the Committee page.

## Phase 4e: Permission tags (done)

Outcome: each permission is one short tag, the same on screen and in the code, and quick to find and give.

Ticket: [008-permission-tags](tickets/008-permission-tags.md). Its acceptance checks are the finish line. Comes from the owner trying the Roles page.

## Phase 4f: Import from contacts (in progress)

Outcome: on a phone, people are chosen from its contacts instead of typed again.

Ticket: [009-import-from-contacts](tickets/009-import-from-contacts.md). Its acceptance checks are the finish line. Real users can only choose from contacts after phase 7 puts myknot online.

## Phase 4g: Guests, first called leads (done)

Outcome: Contributors holds only people who pledged or paid. Everyone else is a guest, on a page of their own, where they are imported.

Ticket: [010-people-not-pledged-yet](tickets/010-people-not-pledged-yet.md). Its acceptance checks are the finish line. Comes from the owner importing people who had promised nothing.

## Phase 4h: Own data only (done)

Outcome: every role starts with its own data only, and each thing more is one small permission in its own module.

Ticket: [011-own-data-only](tickets/011-own-data-only.md). Its acceptance checks are the finish line. Asked for by the owner.

## Phase 4i: Reminders for guests (in progress)

Outcome: each member asks their own guests for a pledge in a few taps, and sees who was asked and when.

Tickets: [013-messages-sent-by-myknot](tickets/013-messages-sent-by-myknot.md) for SMS, and [012-guest-reminders](tickets/012-guest-reminders.md) for WhatsApp, closed in favour of phase 4k. Their acceptance checks are the finish line. The pledge link in a reminder opens for guests only after phase 7 puts myknot online.

## Phase 4j: Message templates (done)

Outcome: the committee writes its own messages in English and Swahili, and myknot sends the right one at the right time.

Ticket: [014-message-templates](tickets/014-message-templates.md). Its acceptance checks are the finish line, and its build order says what comes next: the goal and notices, WhatsApp, email.

## Phase 4k: Invite guests to pledge (done)

Outcome: a member invites one, several or all of their guests in one go, with their own pledge link.

Ticket: [016-invite-guests-to-pledge](tickets/016-invite-guests-to-pledge.md). Its acceptance checks are the finish line.

## Phase 5: Budget (done)

Outcome: the committee compares planned and actual spending.

The contribution goal (`Event.target`) is not part of this: it is money coming in, set under Wedding details and shown on the dashboard. A budget is money going out. They meet in one question: does what was collected cover what still has to be paid?

Ticket: [015-budget](tickets/015-budget.md). Its acceptance checks are the finish line.

## Refinement (done)

Outcome: what the owner ticked from the requirements document is built.

The list is [refinement.md](refinement.md), and only ticked lines are built. Each gets a ticket, or shares one with lines that belong together.

## Phase 7: Launch (planned)

Outcome: real events can use it safely. Includes backups and deployment. Login codes, password reset and limits are built ([024](tickets/024-safe-login.md)).

The server also has to run `npm run sms` beside the app, with `NODE_ENV=production`. Login codes use the same SMS provider: without it, new people can join by invite only. The server in front has to set `X-Forwarded-For` itself, or the limits per visitor count everyone as one or can be dodged. It should also send email from an address that mail services trust. Before real events send SMS: a link to stop them, and the consent rule confirmed.

## Unscheduled

- Upgrading to Prisma 8, which also clears the current `npm audit` warnings.
- Members leaving by themselves. Removing one is built.
- Transferring ownership of an event.
- Invite links carry the token in the address. Before launch, make sure the production server or proxy does not write those addresses to its access logs.
