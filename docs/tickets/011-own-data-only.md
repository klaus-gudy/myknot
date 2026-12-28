# 011: Everyone sees only their own data, unless a permission says more

- **Status:** done (2026-12-29, built without owner review)
- **Phase:** 4h
- **Created:** 2026-12-29

Status moves `draft` → `approved` → `in progress` → `done`. Claude approves its own tickets; answers it chose are marked "(chosen by Claude)".

## Problem

The owner can't give someone one small thing. "Handle contributions and money" is adding, editing, deleting, importing, moving, recording and voiding, for everyone, and "See everyone's contributions" opens four pages at once. The Treasurer and Chairperson see everybody's people from the first day.

The owner asked for:

1. Permissions as small as possible.
2. Complete isolation: every role starts with its own data only. Seeing more, such as other people's contributions or imports, is a permission that is added.
3. Each module (dashboard, contributors, payments and so on) has its own permissions.

## What exists today

Verified in the code:

- 11 permissions in `lib/permissions.ts`, 7 offered on screen. One implies at most one other (`COMES_WITH`).
- `lib/contributor-access.ts` gives one scope (everyone, own, none) to Leads, Contributors, Payments and the dashboard together.
- `recordPayment` and `voidPayment` check a permission but not whose person it is. That is safe only while recording means everyone.
- Every member sees all members and their phone numbers on Committee. `docs/decisions.md` lists that as an open question.
- Everyone who may invite sees and cancels all invitations.
- Imports leave no trace, so "other people's imports" can't be shown.
- Nobody can give a permission they lack (`canChange`, `canAssignRole`).

Assumed: "their own data" for money is the payments of their own people, whoever recorded them.

## Decisions needed

| # | Question | Recommendation | Why | Answer |
|---|---|---|---|---|
| 1 | Do Treasurer and Chairperson start with only their own people too? | Yes. Only the owner sees everything | Asked for: all roles | Given by the owner |
| 2 | What happens in events that exist? | Roles that are still exactly the default get the new default. Changed roles and one person's extras keep what they allowed, in the new permissions | The same rule as in ticket 004. Nothing the owner set by hand is lost | As recommended (chosen by Claude) |
| 3 | Is changing separate from seeing? | Yes, and both come as "own" and "everyone's" | Someone can see everyone and still change only their own, as today | As recommended (chosen by Claude) |
| 4 | Do Secretary and Member get people of their own? | No | They have none today. Less access, and one click to add | As recommended (chosen by Claude) |
| 5 | Who sees the other members? | A permission. Chairperson and Secretary have it, because they give out roles. Phone numbers are another one, which no role starts with | Closes the open question, on the side of less access | As recommended (chosen by Claude) |
| 6 | What is "an import" to look at? | A new record: who, when, how many were added. No names in it | The people themselves are leads and contributors, which have their own permissions | As recommended (chosen by Claude) |
| 7 | Payments without the contributors permission? | Shows name and amount only: no phone, no pledge, no link | Keeps the modules separate | As recommended (chosen by Claude) |
| 8 | Whose is someone added by a member who had no people? | Theirs. Before, such a person was "not assigned" | Otherwise they couldn't see whom they just added | As recommended (chosen by Claude) |

## Proposed change

- **Data:** a table `Import` (event, member, time, added, filled, left out). One migration turns the old permissions into new ones.
- **Permissions:** 11 become 44, of which 40 are offered on screen, in 8 groups. "→" is what comes with it.

| Module | Own | Everyone's |
|---|---|---|
| Dashboard | `see_own_totals` | `see_all_totals`, `see_member_totals` |
| Leads | `see_own_leads`, `add_leads`, `edit_own_leads`, `delete_own_leads` | `see_all_leads`, `edit_all_leads`, `delete_all_leads`, `move_leads` |
| Contributors | `see_own_contributors`, `add_contributors`, `edit_own_contributors`, `delete_own_contributors`, `share_pledge_link` | `see_all_contributors`, `edit_all_contributors`, `delete_all_contributors`, `move_contributors` |
| Payments | `see_own_payments`, `record_own_payments`, `void_own_payments` | `see_all_payments`, `record_all_payments`, `void_all_payments` |
| Imports | `import_people` (and their own imports) | `see_all_imports` |
| Committee | | `see_members`, `see_member_phones`, `manage_member_roles` |
| Invitations | `invite_members` (and their own invites) | `see_all_invitations`, `cancel_all_invitations` |
| Roles | | `view_roles`, `create_roles`, `rename_roles`, `delete_roles`, `manage_permission`, `give_extra_permissions` |

"Everyone's" → the same for "own". Changing → seeing the same people. Recording → seeing those contributors and payments. Not offered, as nothing checks them yet: `view_event`, `manage_event`, `manage_tasks`, `manage_budget`.

Access by default, for new events and untouched roles:

| | Own people, their payments and totals | Records and voids payments | Members | Invites, gives roles | Roles |
|---|---|---|---|---|---|
| Owner | everyone's | everyone's | all, with phones | yes | yes |
| Chairperson | own | own people | all, no phones | yes | yes, only what they hold |
| Treasurer | own | own people | only themselves | no | no |
| Committee | own | no | only themselves | no | no |
| Secretary | none | no | all, no phones | yes | no |
| Member | none | no | only themselves | no | no |

- **Screens:** no access is a 404 and no menu item, as today. A figure someone may not see is left out, never shown as zero. "Imports" is a new page. Permissions are shown under their module.

## Risks

| Risk | Prevention |
|---|---|
| **Someone sees or changes another member's data through an action called directly.** The biggest risk | Every change carries its scope into the database query. A test calls every action as a member with only their own data |
| Paid amounts leak through Contributors to someone without payments: columns, status, or the order by balance | Taken out on the server, and that order is ignored |
| The Treasurer can't record for everyone after the change | Asked for. The owner adds "Record everyone's payments" to the role |
| The migration gives someone more than they had | Tested for each old permission |
| Only the owner can hand out "everyone's" | Follows from the rule that nobody gives what they lack |

## Out of scope

- Permissions for Budget and Tasks, which aren't built.
- Splitting "edit" into name, phone and pledge.
- Imports made before this change: nothing was kept about them.

## Acceptance checks

- [x] 1. With only default roles, nobody but the owner sees another member's leads, contributors, payments, imports, invites or totals
- [x] 2. Each "everyone's" permission opens its own module and no other
- [x] 3. A member cannot edit, delete, move, record for, or void a payment of someone else's person, also by calling the action directly
- [x] 4. Without payments, Contributors shows no paid amount, balance or status, and can't be ordered by balance
- [x] 5. Without contributors, Payments shows no phone or pledge
- [x] 6. Without "See the other members", Committee shows only yourself; phones need their own permission
- [x] 7. Someone who invites sees and cancels only their own invites
- [x] 8. An import is listed for whoever made it, and for others only with "See everyone's imports"
- [x] 9. The migration resets untouched default roles, and changed roles and extras allow what they did before
- [x] 10. Nobody can give a permission they lack
- [x] 11. Permissions are grouped by module, and the changed screens fit at phone width (375px)

## Slices

### Slice 1: Own and everyone's, for each module

- **Result:** the new permissions work on every page and in every action, and existing events are moved over.
- **Touches:** permissions, contributor access, a migration, all pages and actions.
- **Checks:** 1 to 7, 9, 10.
- **Status:** done

### Slice 2: Imports

- **Result:** a page with imports.
- **Touches:** a table, the import action, a page, the menu.
- **Checks:** 8.
- **Status:** done

### Slice 3: Permissions grouped by module

- **Result:** 40 permissions are quick to find.
- **Touches:** the permission editor, the Roles pages.
- **Checks:** 11.
- **Status:** done

## Build notes

- 2026-12-29: replaced decision 1 for the Treasurer, asked for by the owner. The role now starts with everyone's people and payments and records for all of them, so the access table and risks above are out of date for it. See `docs/decisions.md`.
- 2026-12-29: the owner had "Imports" taken out of the menu, because it felt like a copy of Leads. The page still works at its address, and its permissions stay.
- Checks 1 to 10 are covered by tests, mostly `tests/isolation.test.ts` and `tests/own-data-migration.test.ts`. In the browser: the Treasurer's pages, someone else's person by address (404), an import with a wrong row and a row that is someone else's, a member with only "See everyone's payments", the owner's pages, and the role page at 375px.
- "Record everyone's payments" brings seeing everyone's contributors and payments. It doesn't bring leads: a first payment from someone else's lead also needs "See everyone's leads".
- On the Payments page the filter "Recorded by" names the members who recorded the payments shown, also without "See the other members".
- A changed role keeps "See the other members" and their phone numbers, because every member could see them before.
- A running `npm run dev` has to be restarted after the migration, or the Imports page fails: it holds the old database client.
