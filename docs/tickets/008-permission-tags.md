# 008: Permissions are tags, and easy to reach from the Roles page

- **Status:** done (2026-12-28; approved 2026-12-28)
- **Phase:** 4e
- **Created:** 2026-12-28

Status moves `draft` → `approved` → `in progress` → `done`. Only the owner approves.

## Problem

The owner tried the Roles page and the "Access" window from ticket [007](007-roles-and-permissions.md):

1. On the Roles page they found no way to a role's permissions.
2. The list for choosing a permission is long, because each one has a title and a description.
3. A permission has two names: one on screen ("Invite members") and one in the code (`members.invite`).

Afterwards each permission is one short tag, such as `invite_members`: the same word on screen, in the code and in the database. Tags are picked from a short searchable list, show as badges, and are saved together.

## What exists today

Checked in the code and the development database on 2026-12-28:

- **Why the way in was missed:** the Roles list shows only how many permissions a role has. The role's name opens its page, but looks like plain text until the mouse is over it. On a phone nothing shows that it can be tapped. The role's page does have "Add permission" with a search.
- The code has 11 permissions in `lib/permissions.ts`. Seven are offered on screen. Four wait for features or are held by everyone.
- One component, `PermissionEditor`, is used on a role's page and for one person's extras in the "Access" window on Committee.
- On a role's page each choice is saved at once. In the "Access" window everything is saved together.
- Every access check already goes by these permissions, not by role names. The names are in 23 code files and 10 test files.
- They are stored in `Role.permissions` (26 roles in 5 events) and `Membership.extraPermissions` (1 person of 16 has one). Nowhere else.
- TypeScript catches a wrong name in `can(me, …)`, but not where a permission is compared as plain text. Two of those are the checks that stop someone locking themselves out: `onlyWayToManage` in `lib/member-roles.ts` and `changeRole` in `app/actions/roles.ts`.

Assumed, not confirmed:

- "My code should be guided by this permission" means the code uses the same tags as the screen.
- "Saving them all together" is meant for a role's page too, not only for Committee.

## Decisions needed

| # | Question | Recommendation | Why | Answer |
|---|---|---|---|---|
| 1 | What are the tags? | The five you gave, exactly as written, and six in the same style: see the table below | You named five of eleven. Renaming later means another change to the database | As recommended |
| 2 | Is a role also saved all together, with a "Save" button? | Yes, the same as for one person | One way of working in both places. It replaces saving on each click, from ticket 007. Leaving without saving changes nothing | As recommended |
| 3 | Where do the descriptions go? | Out of the list. "What do these mean?" under the badges opens a short explanation of every tag | `handle_contribution` lets someone record and void money, which the tag alone doesn't say. A hint on hover wouldn't work on a phone | As recommended |
| 4 | Does the search still find plain words? | Yes. "money" finds `handle_contribution` | It costs no space and helps those who don't know the tags | As recommended |

The tags:

| Today | Tag | From |
|---|---|---|
| `members.invite` | `invite_members` | you |
| `contributions.view` | `see_all_contributions` | you |
| `contributions.record` | `handle_contribution` | you |
| `roles.view` | `view_roles` | you |
| `roles.manage` | `manage_permission` | you |
| `members.manage` | `manage_member_roles` | proposed |
| `contributions.collect` | `collect_contributions` | proposed |
| `event.view` | `view_event` | proposed, not offered on screen |
| `event.settings` | `manage_event` | proposed, not offered on screen |
| `tasks.manage` | `manage_tasks` | proposed, not offered on screen |
| `budget.manage` | `manage_budget` | proposed, not offered on screen |

## Proposed change

- **Data:** one migration renames the values in `Role.permissions` and `Membership.extraPermissions`. No table or column changes. It stops if it finds a name it doesn't know.
- **Permissions:** only the names change. Nobody gains or loses anything, in new or existing events:

| Role | Tags by default |
|---|---|
| Owner | Everything, whatever their role |
| Chairperson | All |
| Secretary | `invite_members`, `manage_member_roles` |
| Treasurer | `collect_contributions`, `see_all_contributions`, `handle_contribution` |
| Committee | `collect_contributions` |
| Member | None |

  Those not offered on screen are left out of this table, but renamed too. `handle_contribution` still brings `see_all_contributions`, and `manage_permission` still brings `view_roles`.

- **Screens:**
  - **Roles:** each role shows its tags as badges, at most three and then "+4". A button on each row opens the role: "Permissions" for those who may change it, "View" for others. On a phone the badges sit under the name.
  - **A role's page:** its tags as badges, each with an × to remove it. "Add permission" opens the list: only tags, one line each, with a search. It stays open to pick several. New ones look different until saved. "Save" and "Cancel" appear once something changed, with how many members it affects.
  - **One person, in "Access" on Committee:** the same badges and list for extra permissions, saved with their roles as now.
  - **Committee list:** a person's extras are badges under their roles.
  - A tag that can't be removed has no ×, and one that can't be added is greyed out. One short line says why, such as "`view_roles` comes with `manage_permission`".
  - Empty: "No permissions. Members with only this role can see the event, and nothing more." No match: "No permission matches."
  - Refusals and messages use the tags too.

## Risks

| Risk | Prevention |
|---|---|
| **A name missed in the code silently switches off a check.** The biggest risk, above all the two that TypeScript can't see | Make those two checks typed. Search for every old name afterwards: none may be left outside old migrations and old tickets. All access tests keep their expectations, with only the names changed |
| The new code runs before the migration, or the other way round | Everyone but the owner would lose access, never gain it. Both go out together: migrate, then start the new code |
| The migration changes what someone may do | Save a copy of the database first. Compare all 16 memberships before and after, name by name |
| Two people change one role at once, and saving everything together overwrites one of them | Send only what was added and removed, not the whole list. The role stays locked while it is saved, as now |
| Someone picks a tag without knowing what it allows | "What do these mean?", and the search by plain words |

## Out of scope

- Adding new permissions, or making them up on screen. A tag does nothing until code checks it.
- Tags for roles, or choosing roles in the same list.
- Translating the tags.
- Rewriting old tickets and past decisions with the new names.

## Acceptance checks

- [x] 1. After the migration every member may do exactly what they could before
- [x] 2. No old name is left in the code, the tests or the database, except in tests that replay old migrations
- [x] 3. Every tag on screen is the same word as in the code
- [x] 4. From the Roles page, a visible button opens each role's permissions, also on a phone
- [x] 5. The list shows one line per tag. Several can be picked, and show as badges before saving
- [x] 6. Nothing is stored until "Save". "Cancel" puts everything back
- [x] 7. Saving a role applies to everyone who has it on their next click. Saving one person's extras applies to nobody else
- [x] 8. Two people changing one role at the same time lose neither change
- [x] 9. Nobody can add or remove a permission they lack, change their own extras, or remove their own last `manage_permission`, also if they call the server directly
- [x] 10. Someone with only `view_roles` sees the tags, but no way to change them
- [x] 11. Searching "money" finds `handle_contribution`, and the list works with the keyboard
- [x] 12. Every changed screen fits at phone width (375px)

## Slices

### Slice 1: One name for each permission

- **Result:** the code, the database and the screens use the same tags.
- **Touches:** a migration, `lib/permissions.ts` and every file that names a permission, demo data, tests, `docs/architecture.md`.
- **Checks:** 1 to 3.
- **Status:** done (2026-12-28)

### Slice 2: Pick tags, see badges, save together

- **Result:** permissions are easy to reach from the Roles page, and quick to choose for a role or for one person.
- **Touches:** both Roles pages, `PermissionEditor`, the "Access" window, the Committee list, `app/actions/roles.ts` (save several changes at once).
- **Checks:** 4 to 12.
- **Status:** done (2026-12-28)

## Build notes

Filled in while building: surprises, and changes from the plan.

### Slice 1

- The migration was tried on a copy first, then run on the development database. All 26 roles and 16 memberships are the same apart from the names. Backup: `~/.myknot-backups/myknot-before-008.dump`.
- Two test files still use old names on purpose: they run the old migrations, which know only those.
- The two checks against locking yourself out are typed now, so a wrong name there no longer compiles.
- The titles are gone, so "money" moved into the description of `handle_contribution`. The search finds a tag with or without its underscores.
- Refusals name tags too, also those that are on no screen yet, such as `manage_tasks`.
- Until slice 2 the list still shows a description under each tag, and a role is still saved at each click.

### Slice 2

- The list always shows all seven tags, with a tick beside the chosen ones, so it can also take one away again. "Add permission" therefore stays when a role has everything.
- The reason a tag can't be changed stands beside it in the list ("from Treasurer", "with handle_contribution"), and as a full line under the badges if it is chosen.
- Saving a role is all or nothing: if one change is refused, none is stored.
- Choosing `handle_contribution` shows `see_all_contributions` too. Taking the first back before saving takes both back. Once saved, the second stays until it is removed itself, as before.
- At phone width the new button was cut off at first. The number of members now sits under the role's name there.

### After closing

- The owner preferred plain words on screen, so checks 3 and 5 no longer describe what is shown. The tags stay in the code and the database. See the newest entry in `docs/decisions.md`.
