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

Each permission is one tag, such as `invite_members`: the same word in `lib/permissions.ts` and in the database. Renaming one needs a data migration that goes out together with the code. People never see the tag, only its name in `PERMISSION_LABELS`, which can change freely. Roles store a list of them per event, copied from `DEFAULT_ROLES` when the event is created. So **changing `DEFAULT_ROLES` does not change existing events**; that needs a data migration.

A member has one or more roles (`MembershipRole`; the database refuses a role of another event). What they may do is everything any of those roles allows, plus `Membership.extraPermissions`, given to that person only. `lib/member-roles.ts` combines them: load memberships with `WITH_ROLES` and use `memberPermissions`. `getEventForMember` puts the result in `me`; check access with `can(me, …)`, never with one role's own list.

`setMemberRoles` changes a member's roles: it needs `manage_member_roles`, checks every role added or removed with `canAssignRole`, keeps at least one, and refuses your own and the owner's. It locks the member and those roles, so a role can't gain a permission while it is given out. `setExtraPermissions` changes the extras: it needs `manage_permission`, refuses permissions the giver lacks, and refuses your own. Joining an event again clears them. `changeRolePermissions` changes what a role allows for everyone who has it, under the same rules. It takes only what was added and removed, saves all of it or nothing, and locks the role, so two people changing it at once lose neither's changes. It also locks the membership of whoever changes it, so nobody locks themselves out through two roles at once. It refuses removing one that comes with another, and stops a non-owner from removing `manage_permission` if nothing else gives it to them. `PermissionEditor` in `components/permissions/` is the one picker, for a role and for one person's extras. `PERMISSION_CHOICES` in `lib/permissions.ts` lists the ones offered on screen; add a key there when a feature starts checking it.

The owner passes every `can` check. Others can only assign roles whose permissions they hold (`canAssignRole`).

The contributor pages and the Payments page call `requireContributorView(slug)` from the same file, which shows a 404 to members who may see no contributors. Navigation items can name permissions in `components/event/nav.ts`; that only hides the link.

`createRole`, `renameRole` and `deleteRole` need `manage_permission`. The first two lock the event row, so two roles can't get names that differ only in capitals. A role can be deleted when it isn't the default, nobody active or suspended has it, and the person holds every permission it allows (`checkDelete` in `lib/roles.ts`, used by the page and the action). Open invites with a deleted role give the default role, so if there are any, the person must hold what that one allows too. `acceptInvitation` locks the role, so it can't be deleted while someone joins with it.

The Roles pages call `requireRoleView(slug)`, a 404 without `view_roles`. Other pages must not send what a role allows, or another member's extras (`visibleExtras`), to the browser of someone without it.

Enforced so far: `invite_members`, `manage_member_roles`, `view_roles`, `manage_permission`, `collect_contributions`, `see_all_contributions` and `handle_contribution`. The other keys are defined for features that are not built.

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
- **Whether someone is a contributor or a lead is decided only by `onList` and `listOf` in the same file**: a pledge, or a payment that isn't voided, makes a contributor. It is never stored. `lib/people-page.ts` reads what the Contributors and Leads pages share. The person's own page and the search when recording a payment cover both.
- `lib/collectors.ts` holds who a contributor can be assigned to and the totals by member. Those totals add up the same list as the dashboard. `moveContributor` is the only way to change `collectorId` after a contributor is added.
- **Pledge links (`/p/<code>`) are the only place someone without an account can write event data.** `submitPledge` takes the event from the link and adds a contributor for the link's member, or changes the pledge of the one with that phone. Its answer is always the same, so it can't tell who is contributing. Every pledge sent is kept as a `PledgeRequest`, shown on the person's page.
- Lists are imported by `app/actions/contributor-import.ts`. The preview and the import both read the text again on the server, so a changed preview has no effect. The rules for a person typed in the form or imported are in `lib/contributor-input.ts`.
- Contacts chosen on a phone or read from a contacts file (`lib/contacts.ts`) are written as such a list in the browser, and go through the same import.
- Link codes are stored readable, unlike invite tokens, because they open only an empty form. The limit per hour is in `lib/pledges.ts`.
- Whose people the contributors page shows is a filter kept in the address (`lib/contributor-views.ts`), only for members who see everyone. For a collector it is ignored.
- Amounts are whole Tanzanian shillings. `lib/money.ts` reads and shows them.
- Dashboard figures come from `lib/dashboard.ts`, which covers only the people the member may see.

## Payments

- A `Payment` belongs to one contributor. It is never edited or deleted. `voidPayment` marks a wrong one once, with who and why, and that is final.
- Paid amounts and balances are calculated in `lib/payments.ts`, never stored. Voided payments are left out.
- `Payment.completesPledge` marks the payment with which a pledge was fully paid. **Every change to a payment or a pledge must mark again in the same transaction** (`lib/pledge-completion.ts`): `changeContributions` does it for one person and says if they became a contributor or a lead, `markCompletingPayments` for several or a new one.
- Event totals come from `listContributors` in `lib/contributors.ts` and show only on the dashboard. "Outstanding" adds up what each person owes, so one person's extra never hides another's debt.
- The Payments page takes its list from `pageOfPayments` in `lib/payment-list.ts`, limited to contributors in the same scope as the contributors page. Each row has the person and their pledge now.
- `RecordPaymentSteps` in `components/payments/` is the one form for recording, used on three screens. Without a person it starts with `PersonPicker`, whose search (`searchPayers`) is only for those who may record.
- Each opened form has a `submissionId`, unique per event, so sending it twice saves one payment.
- The database refuses to delete a contributor who has payments, and refuses amounts below 1.
- A payment is an amount, who recorded it and when. The form asks only for the amount; the time is `createdAt`. `formatTime` in `lib/dates.ts` shows every moment in Tanzanian time, wherever the server runs.

## Interface

- Long lists are searched and paged by the database. `lib/list-params.ts` reads the search, page and page size from the address; `ListSearch` and `ListFooter` in `components/` are the controls. `pageOfContributors` is the example to copy. The order is read by `lib/list-sort.ts` and changed with `SortHeading`; `ListFilter` narrows a list. When contributors or payments are sorted, everything found is read and sorted in the app, because a balance is not stored and names must sort the same way in both.
- Event pages live in `app/e/[slug]/` and share a layout with the sidebar. Navigation items are in `components/event/nav.ts`.
- `cacheComponents` is on, so request-time data is read inside a `Suspense` boundary. For the pages of an event that is in the layout, in `PageArea`, so a page itself needs none. It does export `instant = false`.
- **Links between pages of one event use `EventLink`** (`components/event/page-area.tsx`), not `Link`. The current page stays until the next is ready, and an outline shows only after 200 ms. A `Suspense` outline would hold every page back 300 ms, because React keeps one on screen that long.
- **Contribution data is cached per event** (`lib/contribution-cache.ts`). The event and the scope are part of what is cached, and access is checked before every read. Every action that changes contributors, payments or pledges ends with `contributionsChanged(eventId)`. A change made by a script shows after about a minute.
- Sessions, memberships, roles and permissions are never cached, and nor is the list of who may collect, so a change to them needs no clearing.
- The browser keeps pages it has shown for 30 seconds (`staleTimes` in `next.config.ts`, an experimental setting). A change made in the same browser, or logging out, clears them. Someone else's change can show up to 30 seconds late there.
- Forms use server actions with `useActionState`. Expected mistakes come back as field errors with the typed values; broken access throws.
- Phone numbers are stored one way, `+255712345678`, whichever way they were typed (`normalizePhone`), and shown as `0712 345 678` (`formatPhone`, on the server). Other countries keep their code.
- `components/ui/` holds shadcn components. Feature components sit in a folder per feature.

## Tests

- Tests in `tests/` call the real rules and server actions against a separate Postgres database. `tests/setup/database-url.ts` refuses any database whose name does not end in `_test`.
- Only cookies and `next/cache` are replaced (`tests/setup/next.ts`), so tests always read the database. `tests/contribution-cache.test.ts` checks that every change clears the cache; add new changes there. Tables are emptied before each test, and test files run one at a time.
- `tests/helpers.ts` creates users, events and members, and signs in as any of them.
- Pages are not tested automatically, because Vitest does not support async server components. Check them in the browser.
