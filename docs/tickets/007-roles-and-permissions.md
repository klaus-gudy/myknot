# 007: Roles have their own page, and a member can have several

- **Status:** done (approved and finished 2026-12-28)
- **Phase:** 4d
- **Created:** 2026-12-28

Status moves `draft` → `approved` → `in progress` → `done`. Only the owner approves.

## Problem

Who may do what should be set on screen, not in code, and today that is only half true:

1. A member has exactly one role. Someone who is both Secretary and Treasurer needs a role made for the mix, or extras added one by one.
2. Nobody can change a member's role after they join. The only way is a change in the database.
3. Roles are a tab on Committee that every member can open, down to the lowest role.
4. Changing a role means a list of tick boxes in a small window. It gets longer with every feature.

Afterwards, roles have their own menu that needs a permission to see. Opening a role shows what it allows, with a search to add more. A member can have several roles and may do everything any of them allows. One person can still be given a single permission by themselves.

## What exists today

Checked in the code and the development database on 2026-12-28.

Already works, from ticket [004](004-collecting-pledges.md):

- Permissions are stored on each event's roles (`Role.permissions`) and can be changed on screen (`setRolePermissions`).
- One person can have permissions of their own (`Membership.extraPermissions`, `setExtraPermissions`). **This is the exception asked for.** Extras add to the role and never take away.
- Nobody can give or remove a permission they lack, or change their own extras. The owner may do everything.

What this ticket has to change:

- `Membership.roleId` is one required role. It is used by `getEventForMember`, `listUserEvents`, `listCollectors`, `acceptInvitation`, `setExtraPermissions`, `setRolePermissions`, the Committee page, the dashboard heading, the event switcher, the demo data and the test helpers.
- `members.manage` exists and Chairperson and Secretary hold it, but no code checks it. It is not offered on screen.
- No permission covers seeing roles.
- Roles cannot be created, renamed or deleted.
- **Nothing about permissions is kept in the login.** The cookie is a random token. `getEventForMember` reads the permissions from the database on every request, so a change works on the next click.
- Base UI 1.9.0, already installed, has a combobox for the searchable list. The project has no component for it yet.

Every action on event data already checks a permission on the server:

| Actions | Permission |
|---|---|
| Create and cancel invites | `members.invite` |
| Change a role, give extras | `roles.manage` |
| Create and turn off one's own pledge link | `contributions.collect` |
| Add, import, edit, delete contributors | `contributions.collect` for their own, `contributions.record` for everyone's |
| Move a contributor, record and void payments | `contributions.record` |

Outside this on purpose: signing up, logging in and out, creating an event, answering an invite, and pledging through a public link. Those people have no role in the event yet, or none at all.

The development database has 5 events with the 5 default roles each, all with their default permissions, and 16 memberships. One has an extra.

Assumed, not confirmed:

- "A specific user receiving that permission only" means one person gets one permission without their role changing. That is what extras do.
- "Dynamic" means choosing which role holds which permission. The list of permissions itself stays in the code, because a permission does nothing until some code checks it.

## Decisions needed

| # | Question | Recommendation | Why | Answer |
|---|---|---|---|---|
| 1 | You asked for permissions in the access token, working after logging out and in. Keep that? | No. Keep reading them on every request, so a change works at once and nobody logs in again | In a token, someone whose access to money is removed keeps it until they log out, up to 30 days. One login also covers several events, each with other permissions. Today's way gives what you asked for, sooner | As recommended |
| 2 | Who sees the Roles menu? | A new permission, "See roles". By default only Chairperson has it, and the owner always. "Manage permissions" includes it | What was asked. Everyone else loses the Roles tab they have today, but still sees each member's role names on Committee | As recommended |
| 3 | Who may change a member's roles? | Those with `members.manage`, shown as "Manage members' roles". Only roles whose permissions they hold themselves, for adding and for removing. Never their own | Giving out roles is a different job from deciding what a role allows. **Secretaries hold this already, so they gain it:** they could give or remove Secretary and Member, nothing higher | As recommended |
| 4 | Must a member have at least one role? | Yes | "No role" would mean the same as the Member role, and be one more case to handle everywhere | As recommended |
| 5 | Can an invite carry several roles? | No, one. Add more after they join | Keeps inviting short. It can be added later without undoing anything | As recommended |
| 6 | Does this include creating, renaming and deleting roles? | Yes, as the last slice, moved here from phase 7 | A Roles page where no role can be added feels unfinished, and several roles per person makes small roles useful, such as "Cashier" | As recommended |
| 7 | Split permissions further, such as one just for voiding payments or importing? | Not now | Voiding was decided on 2026-12-27. With this page, a new permission later is one line and one check | As recommended |

## Proposed change

- **Data:**
  - A new table `MembershipRole` links members to roles. The database refuses a role of another event, and the same role twice.
  - One migration copies each membership's role into it, including people who left, then removes `Membership.roleId`.
  - The same migration adds `roles.view` to every role and every person's extras that have `roles.manage`.
  - `Role.permissions` and `Membership.extraPermissions` stay as they are.
- **Permissions:** what a member may do is all their roles' permissions, plus their extras. `getEventForMember` still works this out in one place, and `can(me, …)` is unchanged, so features built on it don't change.
  - New: `roles.view`. Starts being checked: `members.manage`.

Access by default, for new and existing events alike:

| | See Roles | Change what roles allow, give extras | Change a member's roles |
|---|---|---|---|
| Owner | yes | yes | any role |
| Chairperson | yes | yes, only what they hold | any role they fully hold; by default all |
| Secretary | no (loses the tab) | no | **new:** Secretary and Member |
| Treasurer, Committee, Member | no (lose the tab) | no | no |

- **Screens:**
  - **Menu:** "Roles", under Committee, only for those who may see it. Anyone else who types the address gets a 404.
  - **Roles:** each role with its number of permissions and members. Opens the role.
  - **A role's page:** what it allows, in plain words with the description, and who has it. With `roles.manage`: "Add permission" opens a list to search, showing only what the role lacks. Choosing one applies it at once. Each permission has a remove button. Ones that can't be changed say why: you lack it yourself, it comes with another, or you would lock yourself out. A line says how many members a change affects.
    - Empty: "Members with only this role can see the event, and nothing more." No search match: "No permission matches". Everything added: the button goes.
  - **Committee:** the Roles tab goes. A member shows all their roles, then extras as now. One window, "Access", holds their roles and their extra permissions, each part only for those who may change it. Extras use the same search. Extras already covered by a role say which one.
  - **Dashboard heading and event switcher:** list all roles, such as "Secretary, Treasurer". The dashboard's "Roles" count shows only to those who may see roles.

## Risks

| Risk | Prevention |
|---|---|
| **Someone gains access they shouldn't.** The biggest risk: this changes the one place all access comes from | Combining stays in one function. Before and after the migration, compare what every member in the development database may do; the only differences allowed are `roles.view`. The existing access tests must pass with the same expectations |
| A member adds roles up to more than their own access, or to themselves | Every role added or removed is checked against what the giver holds, and your own roles are refused on the server |
| A role gains a permission while someone is giving it out, so more is given than was checked | Check and save in one transaction, with the role and the membership locked |
| Someone locks themselves out by removing "Manage permissions" from a role of theirs | Refused only if no other role or extra of theirs still gives it. The owner can always repair it |
| Someone who left and is invited back keeps old roles | Accepting an invite replaces all roles and clears extras, as today |
| Removing a role leaves contributors with a member who can no longer collect | Already handled: they show under that member, and someone who can record moves them |
| A role can't be given because of a permission not shown on screen, such as `tasks.manage` | The refusal names the permission. Not ignored, or access would appear when that feature is built |
| Ticket 006 is being built now and changes the same Committee page, demo data and caching | Build this after 006 is done. If 006 caches lists of members or roles, changing either must clear them |
| 006 shows pages seen before again for up to 30 seconds, so a removed menu item can linger | Only what was already on their screen. The server refuses the action at once |

## Out of scope

- Taking a permission away from one person while their role allows it. Extras only add, as decided on 2026-12-27. Give them a smaller role instead.
- Making up new permissions on screen.
- Suspending or removing members, and transferring ownership.
- A history of who changed which permission. Worth a look before launch.
- Roles shared between events.

## Acceptance checks

Several roles:
- [x] 1. After the migration every member may do exactly what they could before, except that those with `roles.manage` also have `roles.view`
- [x] 2. A member with Secretary and Treasurer can invite and record payments. Removing Treasurer stops the second on their next click, without logging in again
- [x] 3. A permission given to one person works for them, and nobody else with the same roles gets it. It stays when their roles change
- [x] 4. Someone with "Manage members' roles" cannot give or remove a role that allows more than they may, nor change their own roles
- [x] 5. A member's last role cannot be removed, and a role of another event is refused
- [x] 6. Someone who left and is invited back has only the invited role, and no extras

Roles page:
- [x] 7. Someone without "See roles" has no menu item, gets a 404 on both pages, and finds no role's permissions in any page's source
- [x] 8. Someone who may see but not manage gets no buttons, and the server refuses the action if called directly
- [x] 9. Searching finds a permission by its name or description. Choosing it applies it, and a member with that role can use it on their next click
- [x] 10. Nobody can add or remove a permission they lack, or remove their own last source of "Manage permissions"
- [x] 11. Two people changing one role at the same time lose neither change

Creating roles:
- [x] 12. A new role starts with no permissions. Names are unique within the event
- [x] 13. A role that someone has, or the default role, cannot be deleted. Deleting one also needs every permission it holds

Everywhere:
- [x] 14. Every action still checks its permission on the server
- [x] 15. Every changed screen fits at phone width (375px), and the search works with the keyboard

## Slices

### Slice 1: A member can have several roles

- **Result:** roles can be added to and removed from a member on Committee, and all of them count.
- **Touches:** a migration, `lib/events.ts`, `lib/permissions.ts`, `lib/collectors.ts`, accepting invites, `app/actions/members.ts`, `app/actions/roles.ts`, the Committee page, everywhere a role name shows, demo data, test helpers.
- **Checks:** 1 to 6.
- **Status:** done (2026-12-28)

### Slice 2: The Roles page

- **Result:** roles have their own menu and page, with a search to add permissions.
- **Touches:** `nav.ts`, two new pages, a combobox component, `app/actions/roles.ts` (add or remove one permission), removing the Roles tab, the dashboard count, extras in the "Access" window.
- **Checks:** 7 to 11.
- **Status:** done (2026-12-28)

### Slice 3: Create, rename and delete roles

- **Result:** a committee can shape its own roles.
- **Touches:** `app/actions/roles.ts`, the Roles pages.
- **Checks:** 12 and 13.
- **Status:** done (2026-12-28)

14 and 15 are checked in every slice.

## Build notes

Filled in while building: surprises, and changes from the plan.

### Slice 1

- All 16 memberships in the development database were compared before and after the migration. The only difference is `roles.view` for the 5 who have `roles.manage`. Backup: `~/.myknot-backups/myknot-before-007.dump`.
- The rule that a role someone holds can't be deleted is checked at the end of a transaction. Checked at once, it also stopped a whole event from being deleted; a test caught that.
- The "Access" window came in this slice, because roles needed a place to be changed. Extras are in it, still as tick boxes. Slice 2 adds the search.
- The owner's roles can't be changed by anyone. It would change nothing, as the owner may do everything.
- When a role allows more than the person giving it may do, the window says which permissions only to those who may see roles. The answer from the server always says which.
- `roles.view` is stored but not offered on screen yet, as nothing checks it until slice 2. `members.manage` is offered now, so the tests that list what is offered were updated.
- New demo data gives Baraka Mollel two roles. The demo event already in the development database was not replaced.
- `next dev` once warned about `new Date()` in `getSession`, right after starting, for a login that had expired. It did not come back, and the build passes.

### Slice 2

- On a role's page each change is saved at once. In the "Access" window nothing is saved until "Save", because roles and extras are changed there together.
- Removing "Handle contributions and money" leaves "See everyone's contributions" on the role, which can then be removed too. The same goes for "Manage permissions" and "See roles".
- In the search, a permission that can't be added is shown greyed out with the reason, instead of being left out.
- With no Roles tab, someone who can't invite has only the list of members on Committee, so no tabs are shown.

### Slice 3

- Names are compared without capitals, so "cashier" is refused beside "Cashier".
- "Delete" is always shown to those who may manage. If the role can't be deleted, the window says why instead of asking.
- A suspended member still counts as having the role. Someone who left doesn't, and gets a new role if they are invited back.
- Open invites with a deleted role give the default role. The window says how many there are before deleting.

### Closing review

All 15 checks were verified again on 2026-12-28, and the migration was replayed on the backup from before it: all 16 memberships keep their access. The review found and fixed:

- Deleting a small role turned its open invites into the default role, even if that allows more than the person deleting may do. That is now refused.
- Someone with two roles that let them manage permissions could remove it from both at the same moment and lock themselves out.
- For an invite whose role was deleted, Committee could name another role than the one the invite gives.
