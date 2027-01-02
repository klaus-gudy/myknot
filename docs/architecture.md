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

`setMemberRoles` changes a member's roles: it needs `manage_member_roles`, checks every role added or removed with `canAssignRole`, keeps at least one, and refuses your own and the owner's. It locks the member and those roles, so a role can't gain a permission while it is given out. `setExtraPermissions` changes the extras: it needs `give_extra_permissions`, refuses permissions the giver lacks, and refuses your own. Joining an event again clears them. `changeRolePermissions` changes what a role allows for everyone who has it: it needs `manage_permission`, under the same rules. It takes only what was added and removed, saves all of it or nothing, and locks the role, so two people changing it at once lose neither's changes. It also locks the membership of whoever changes it, so nobody locks themselves out through two roles at once. It refuses removing one that comes with another, and stops a non-owner from removing `manage_permission` if nothing else gives it to them. `PermissionEditor` in `components/permissions/` is the one picker, for a role and for one person's extras. `PERMISSION_CHOICES` in `lib/permissions.ts` lists the ones offered on screen, by module; add a key there when a feature starts checking it.

**Each module has its own permissions, in pairs: one's own data and everyone's.** Every default role starts with own data only, and seeing more is a permission someone adds. What comes with a permission is in `COMES_WITH`: everyone's brings one's own, and changing brings seeing. A new module gets the same: `see_own_x`, `see_all_x`, and one permission for each thing done to it. `tests/isolation.test.ts` opens every page and calls every action as someone who has only their own; add new ones there.

The owner passes every `can` check. Others can only assign roles whose permissions they hold (`canAssignRole`).

The pages with data of their own call a check from the same file that gives the scope and shows a 404 to members who may see nothing there: `requirePeopleView(slug, list)`, `requirePersonView`, `requirePaymentView`, `requireImportView` and `requireRoleView`; `requireView(slug, permission)` is for the rest. Actions use `requirePermission`, or `requirePeople` when it depends on whose person it is. Navigation items can name permissions in `components/event/nav.ts`; that only hides the link.

Committee shows only the viewer without `see_members`, and other members' phones only with `see_member_phones`. Names of members still show where they are part of something the viewer may see: who recorded a payment, or whose person a contributor is. Those with `invite_members` see and cancel their own invites; `see_all_invitations` and `cancel_all_invitations` cover the rest.

`createRole`, `renameRole` and `deleteRole` need `create_roles`, `rename_roles` and `delete_roles`. The first two lock the event row, so two roles can't get names that differ only in capitals. A role can be deleted when it isn't the default, nobody active or suspended has it, and the person holds every permission it allows (`checkDelete` in `lib/roles.ts`, used by the page and the action). Open invites with a deleted role give the default role, so if there are any, the person must hold what that one allows too. `acceptInvitation` locks the role, so it can't be deleted while someone joins with it.

The Roles pages call `requireRoleView(slug)`, a 404 without `view_roles`. Other pages must not send what a role allows, or another member's extras (`visibleExtras`), to the browser of someone without it.

Every permission is enforced except `manage_tasks`, which is defined for a feature that is not built.

## Sessions and invitations

- Session cookies and invite links are random tokens. The database keeps only their SHA-256 hash (`lib/auth/tokens.ts`). Sessions last 30 days, invites 7.
- `next.config.ts` keeps invite tokens out of the development terminal: it hides action arguments and requests whose address holds a token. A new address with a token in it must be added there.
- An invite is for one phone number. Accepting needs the link and an account with that number.
- **Login codes** (`lib/auth/codes.ts`): signing up without an invite, and replacing a forgotten password, take a code sent by SMS. It is stored hashed, and works once, for 10 minutes and 5 tries. Outside production, when no SMS goes out, the page shows the code; in production nothing is shown, and without an SMS provider nobody gets one.
- A new password ends every session of that person.
- **Limits** (`lib/auth/limits.ts`): `takeAttempt` counts logins, codes and public pledges per phone and internet address, as rows in `Attempt`, hashed. Anything new that works without logging in needs one. The address is the last one in `X-Forwarded-For`, so the server in front must set that header. `npm run sms` deletes old rows.
- Inviting the same number again revokes the earlier pending link. If someone else sent it, that takes `cancel_all_invitations`, and the person is told whose link ended; without it the invite is refused.
- `Session.activeEventId` remembers the last event opened.

## Contributors

- A `Contributor` is a name with an optional phone and one pledge, not an account. A phone can appear once per event, enforced by the database.
- `Contributor.collectorId` is the member whose person this is. Null means not assigned.
- **Which contributors a member may see or change is decided only in `lib/contributor-access.ts`.** `visiblePeople`, `editablePeople`, `deletablePeople`, `movablePeople` and `payablePeople` give a scope for each list, guests and contributors: everyone, only their own, or none. `visiblePayments`, `voidablePayments` and `visibleTotals` give one for payments and the dashboard. Every query takes a scope and builds its filter with `contributorsIn`, which can hold an `OR`: combine it with other conditions through `AND`. New queries must do the same.
- One module must not tell what another hides. Without someone's payments, `personFor` and `readPeoplePage` leave out what they paid, and the list can't be ordered by balance. Without everyone in Contributors, `pageOfPayments` gets `namesOnly`: no phone, pledge or link.
- Whoever adds or imports someone becomes their collector, so nobody adds a person they can't see.
- **Whether someone is a contributor or a guest is decided only by `onList` and `listOf` in the same file**: a pledge, or a payment that isn't voided, makes a contributor. It is never stored. `lib/people-page.ts` reads what the Contributors and Guests pages share. The person's own page and the search when recording a payment cover both.
- `lib/collectors.ts` holds who a contributor can be assigned to and the totals by member. Those totals add up the same list as the dashboard. `moveContributor` is the only way to change `collectorId` after a contributor is added.
- **Pledge links (`/p/<code>`) are the only place someone without an account can write event data.** `submitPledge` takes the event from the link and adds a contributor for the link's member, or changes the pledge of the one with that phone. Its answer is always the same, so it can't tell who is contributing. Every pledge sent is kept as a `PledgeRequest`, shown on the person's page.
- Lists are imported by `app/actions/contributor-import.ts`. The preview and the import both read the text again on the server, so a changed preview has no effect. Each import that changed something is kept as an `Import`: who, when and how many, without names. The Imports page reads them with `lib/imports.ts`. The rules for a person typed in the form or imported are in `lib/contributor-input.ts`.
- Contacts chosen on a phone or read from a contacts file (`lib/contacts.ts`) are written as such a list in the browser, and go through the same import.
- Link codes are stored readable, unlike invite tokens, because they open only an empty form. The limit per hour is in `lib/pledges.ts`.
- Whose people the contributors page shows is a filter kept in the address (`lib/contributor-views.ts`), only for members who see everyone. For a collector it is ignored.
- Amounts are whole Tanzanian shillings. `lib/money.ts` reads and shows them.
- Dashboard figures come from `lib/dashboard.ts`, which covers only the people the member may see.

## Groups and inactive people

- A `Group` holds people; someone is in one at most. Its pledge is never stored: it is what its people pledged together.
- Someone with `inactiveAt` is left out of lists and gets no messages. Their money still counts in the totals.

## History and notices

- `record(tx, …)` in `lib/history.ts` keeps who changed what, in the same transaction as the change. What can be recorded is in `KINDS`. Never put a phone number, address or message text in it.
- Notices (`lib/notices.ts`) are the same rows, read by what the member may see. Nothing is stored for them except when someone last looked.
- `lib/goal.ts` announces each quarter of the goal once.

## Status of an event

`lib/event-status.ts` says what each status allows. An archived event is read-only because `permissionsWhenArchived` takes every permission to change something from everyone, the owner too. It keeps those named `see_…` or `view_…`, so never name one like that if it changes something.

## Reports

- `REPORTS` in `lib/reports.ts` lists them: who may see each, its columns and how it is read. The page, the CSV and the Excel file all use the same rows, in the member's own scope.
- Downloads go through `app/e/[slug]/reports/download`, which checks `download_reports` and keeps each one in the history. A PDF is made by printing the page.
- `lib/excel.ts` writes the Excel file, without a library.

## Payments

- A `Payment` belongs to one contributor. It is never edited or deleted. `voidPayment` marks a wrong one once, with who and why, and that is final.
- Paid amounts and balances are calculated in `lib/payments.ts`, never stored. Voided payments are left out.
- `Payment.completesPledge` marks the payment with which a pledge was fully paid. **Every change to a payment or a pledge must mark again in the same transaction** (`lib/pledge-completion.ts`): `changeContributions` does it for one person and says if they became a contributor or a guest, `markCompletingPayments` for several or a new one.
- Event totals come from `listContributors` in `lib/contributors.ts` and show only on the dashboard. "Outstanding" adds up what each person owes, so one person's extra never hides another's debt.
- The Payments page takes its list from `pageOfPayments` in `lib/payment-list.ts`, in the scope from `visiblePayments`. Each row has the person and their pledge now.
- `recordPayment`, `voidPayment` and editing a person check the scope again inside the transaction, after locking the person (`changeContributions`).
- `RecordPaymentSteps` in `components/payments/` is the one form for recording, used on three screens. Without a person it starts with `PersonPicker`, whose search (`searchPayers`) is only for those who may record.
- Each opened form has a `submissionId`, unique per event, so sending it twice saves one payment.
- The database refuses to delete a contributor who has payments, and refuses amounts below 1.
- A payment is an amount, who recorded it and when. The form asks only for the amount; the time is `createdAt`. `formatTime` in `lib/dates.ts` shows every moment in Tanzanian time, wherever the server runs.

## Forms

- Every field for shillings is an `AmountInput`, or a `FormField` with `amount`. It puts the commas in while someone types; the server still checks with `parseAmount`.
- A form that fills a page has Save at the top, off until something differs from what is saved. In a dialog the button stays at the bottom.

## Budget

`lib/budget.ts` reads, `app/actions/budget.ts` changes. A `BudgetItem` has a planned amount; an `Expense` is money spent on it. Spent, still to pay and over the plan are calculated, never stored.

- An expense never changes. Like a payment, it is voided with a reason, and `submissionId` stops a form from saving twice.
- "Still to pay" is added up item by item, never below 0, so one that went over doesn't hide what others need.
- The totals are on the dashboard, from `getDashboardFigures`, with their own permission: `see_budget_totals`. Money in hand also takes `see_all_totals`, because it tells what the whole event collected. The Budget page shows only the items, with `see_budget`.

## Messages

`lib/messages` holds everything. An action puts a `Message` row in the queue (`queue.ts`), and `scripts/send-messages.ts`, a program of its own, sends it (`sender.ts`) through the provider (`provider.ts`).

- `queue.ts` is the only way in: `queueMessages` when a member presses Send, `queueOccasion` for automatic ones, `queueTest` for a test. Each locks the event row, so the limit (`Event.smsLimit`) and "never twice" hold when two people press Send.
- **Just before sending, `prepare.ts` checks everything again** (the person, whom the message is for, the template, the rule, the member's permission) and writes the text with the facts of that moment. If anything changed, the message is cancelled. The exact text and its version are then kept on the `Message`. The phone number never is. Nothing has to be cancelled when someone pledges.
- **WhatsApp:** a member can also invite their own guests from their own WhatsApp (`mayUseWhatsApp` in `channels.ts`). myknot writes the text into a chat link, and `keepWhatsApp` in `queue.ts` keeps that it was opened: a `Message` with the channel `WHATSAPP`, sent at once, that uses 0 SMS and never waits in the queue. The rules on how often someone is asked count both channels together.
- **Email** is a channel of the same queue (`mailer.ts`, through SMTP), with its own permission `send_email` and its own limit `Event.emailLimit`. Automatic messages use it only for people who can't get an SMS. Without a text of its own, an email uses the SMS text and the event's name as subject.
- Status: waiting, sending, sent, delivered, or failed, unsure, cancelled. Whatever was `SENDING` when a sender stopped becomes `UNSURE`.
- **Templates:** the originals are in `catalogue.ts`. `templates.ts` adds what an event changed (`MessageTemplate`, `MessageText`). Saving adds a version and never overwrites one. `engine.ts` fills in `{{name}}` and `{{name|default:words}}`, and nothing else: there is no code in a template.
- **To add a variable**, put it in `variables.ts` and its value in `values.ts`. Its group decides which messages can use it (`GROUPS_FOR` in `audiences.ts`). To add a message, put it in `catalogue.ts`; a test checks both languages.
- **Automatic messages:** a `MessageRule` joins a trigger (`triggers.ts`) to a template. Actions call `occasions.ts` after their change is saved, so a message can never undo a payment. `queueDated` handles those with a date, from the sender, on that day only. `Message.occasion` is unique in the event, so nothing is sent twice.
- A text with totals or payments can be previewed and sent only by a member who may see those (`mayRead` in `app/actions/messages.ts`).
- Don't import `lib/contributors.ts` or `lib/collectors.ts` in code the sender uses: `next/cache` doesn't work outside the app.
- Which provider is used, and who can be reached, comes from `.env`: see `settings.ts` and `.env.example`.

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
- Only cookies, request headers, `after` and `next/cache` are replaced (`tests/setup/next.ts`), so tests always read the database. `tests/contribution-cache.test.ts` checks that every change clears the cache; add new changes there. Tables are emptied before each test, and test files run one at a time.
- `tests/helpers.ts` creates users, events and members, and signs in as any of them.
- Pages are not tested automatically, because Vitest does not support async server components. Check them in the browser.
