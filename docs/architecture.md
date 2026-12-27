# Architecture

How the code works today. Update it when a ticket changes one of these facts.

## Tenancy

An `Event` is the tenant. A `User` is one global identity, found by phone, who joins events through `Membership`. Event-owned tables carry an `eventId`. The schema is `prisma/schema.prisma`.

## Access checks

| Layer | File | What it does |
|---|---|---|
| Proxy | `proxy.ts` | Sends visitors with no session cookie to login. A convenience, not security |
| Page | `lib/event-context.ts` | `getEventContext(slug)`: valid session and active membership, or login / 404. Cached per request |
| Action | `app/actions/*.ts` | Each action checks session, membership and permission itself. `lib/action-context.ts` holds the check shared by contributors and payments |

Permission keys live in `lib/permissions.ts`. Roles store a list of them per event, copied from `DEFAULT_ROLES` when the event is created. So **changing `DEFAULT_ROLES` does not change existing events**; that needs a data migration.

What a member may do is their role's permissions plus `Membership.extraPermissions`, given to that person only. `getEventForMember` combines them into `me`; check access with `can(me, …)`, never with the role's own list. `setExtraPermissions` changes the extras: it needs `roles.manage`, refuses permissions the giver lacks, and refuses your own. Joining an event again clears them. `setRolePermissions` changes a role for everyone who has it, under the same rules, and stops a non-owner from removing `roles.manage` from their own role. `PERMISSION_CHOICES` in `lib/permissions.ts` lists the ones offered on screen; add a key there when a feature starts checking it.

The owner passes every `can` check. Others can only assign roles whose permissions they hold (`canAssignRole`).

The contributor pages and the Payments page call `requireContributorView(slug)` from the same file, which shows a 404 to members who may see no contributors. Navigation items can name permissions in `components/event/nav.ts`; that only hides the link.

Enforced so far: `members.invite`, `roles.manage`, `contributions.collect`, `contributions.view` and `contributions.record`. The other keys are defined for features that are not built.

## Sessions and invitations

- Session cookies and invite links are random tokens. The database keeps only their SHA-256 hash (`lib/auth/tokens.ts`). Sessions last 30 days, invites 7.
- `next.config.ts` keeps invite tokens out of the development terminal: it hides action arguments and requests whose address holds a token. A new address with a token in it must be added there.
- An invite is for one phone number. Accepting needs the link and an account with that number. Phone ownership is not otherwise verified yet.
- Inviting the same number again revokes the earlier pending link.
- `Session.activeEventId` remembers the last event opened.

## Contributors

- A `Contributor` is a name with an optional phone and one pledge, not an account. A phone can appear once per event, enforced by the database.
- `Contributor.collectorId` is the member whose person this is. Null means not assigned.
- **Which contributors a member may see or change is decided only in `lib/contributor-access.ts`.** `visibleContributors` and `editableContributors` give a scope: everyone, only their own, or none. Every contributor query takes a scope and builds its filter with `contributorsIn`. New queries must do the same.
- `lib/collectors.ts` holds who a contributor can be assigned to and the totals by member. Those totals add up the same list as the dashboard. `moveContributor` is the only way to change `collectorId` after a contributor is added.
- **Pledge links (`/p/<code>`) are the only place someone without an account can write event data.** `submitPledge` takes the event from the link, only adds a `PledgeRequest`, and never looks up contributors, so its answer can't tell who is contributing. A `PledgeRequest` counts for nothing until `acceptPledge` turns it into a contributor.
- Lists are imported by `app/actions/contributor-import.ts`. The preview and the import both read the text again on the server, so a changed preview has no effect. The rules for a person typed in the form or imported are in `lib/contributor-input.ts`.
- Link codes are stored readable, unlike invite tokens, because they open only an empty form. The limits, and the filter for whose pledges a member may handle, are in `lib/pledges.ts`.
- The tabs of the contributors page are in `lib/contributor-views.ts`, and only exist for members who see everyone. A collector's address settings for them are ignored.
- Amounts are whole Tanzanian shillings. `lib/money.ts` reads and shows them.
- Dashboard figures come from `lib/dashboard.ts`, which covers only the people the member may see.

## Payments

- A `Payment` belongs to one contributor. It is never edited or deleted. `voidPayment` marks a wrong one once, with who and why, and that is final.
- Paid amounts and balances are calculated in `lib/payments.ts`, never stored. Voided payments are left out.
- Event totals come from `listContributors` in `lib/contributors.ts` and show only on the dashboard. "Still expected" adds up what each person owes, so one person's extra never hides another's debt.
- The Payments page takes its list from `pageOfPayments` in `lib/payment-list.ts`, limited to contributors in the same scope as the contributors page. `pledgeStanding` says beside each payment where the pledge stands now.
- `RecordPaymentSteps` in `components/payments/` is the one form for recording, used on three screens. Without a person it starts with `PersonPicker`, whose search (`searchPayers`) is only for those who may record.
- Each opened form has a `submissionId`, unique per event, so sending it twice saves one payment.
- The database refuses to delete a contributor who has payments, and refuses amounts below 1.
- `receivedOn` is a day without a time. `lib/dates.ts` decides what "today" is in Tanzania, wherever the server runs. Moments, like when a payment was recorded, are shown with a time in Tanzania by `formatTime`.

## Interface

- Long lists are searched and paged by the database. `lib/list-params.ts` reads the search, page and page size from the address; `ListSearch` and `ListFooter` in `components/` are the controls. `pageOfContributors` is the example to copy.
- Event pages live in `app/e/[slug]/` and share a layout with the sidebar. Navigation items are in `components/event/nav.ts`.
- `cacheComponents` is on, so request-time data is read inside a `Suspense` boundary. Pages follow one shape: a sync page component, a `Suspense` with `PageSkeleton`, and an async component that does the work.
- Forms use server actions with `useActionState`. Expected mistakes come back as field errors with the typed values; broken access throws.
- Phone numbers are stored one way, `+255712345678`, whichever way they were typed (`normalizePhone`), and shown as `0712 345 678` (`formatPhone`, on the server). Other countries keep their code.
- `components/ui/` holds shadcn components. Feature components sit in a folder per feature.

## Tests

- Tests in `tests/` call the real rules and server actions against a separate Postgres database. `tests/setup/database-url.ts` refuses any database whose name does not end in `_test`.
- Only cookies and `revalidatePath` are replaced (`tests/setup/next.ts`). Tables are emptied before each test, and test files run one at a time.
- `tests/helpers.ts` creates users, events and members, and signs in as any of them.
- Pages are not tested automatically, because Vitest does not support async server components. Check them in the browser.
