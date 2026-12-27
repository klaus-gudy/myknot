# 004: Collecting pledges, and giving people extra permissions

- **Status:** done (2026-12-27)
- **Phase:** 4
- **Created:** 2026-12-27

Status moves `draft` → `approved` → `in progress` → `done`. Only the owner approves.

## Problem

A committee raises money by each member asking their own people: family, colleagues, friends. Today one person has to type in every contributor, and everyone who can see contributions sees all of them.

- **The supporter** cannot pledge without someone typing it in for them.
- **The member collecting** cannot tell their own people from everyone else's, and has no way to bring in a list they already keep.
- **The person overseeing** sees one long list, and not which member brought in what.
- **The owner** cannot trust one person with more without changing their role, and cannot change what a role allows.

## What exists today

Checked in the code and the development database on 2026-12-27:

- One role per member (`Membership.roleId`). Permissions come only from `Role.permissions`, a list copied from `DEFAULT_ROLES` when the event is created (`lib/permissions.ts`).
- Six places build "what may this person do" from the role by hand: `lib/action-context.ts`, `lib/event-context.ts`, `app/actions/invitations.ts`, and the event layout, dashboard and committee pages.
- `contributions.view` and `contributions.record` mean **every** contributor in the event. There is no "only mine".
- `Contributor.createdById` says who typed the row in, not whose person it is.
- A phone can appear once per event, enforced by the database.
- `roles.manage` and `members.manage` exist as keys, but nothing checks them yet. Only the Chairperson role holds `roles.manage`.
- Someone who left and is invited back keeps their old `Membership` row, with a new role (`acceptInvitation`).
- `proxy.ts` guards only `/onboarding` and `/e/…`, so a public page can exist elsewhere, as `/invite/…` does.
- There is no rate limiting anywhere.
- 4 events, all with unchanged default roles; 6 active members, none with the Committee role; 1 contributor; no payments.

Assumed, not confirmed:

- Collectors pass money on to the treasurer, who records it.
- Most supporters open the link on a phone, from WhatsApp, and have no myknot account.
- Members keep their lists in a spreadsheet or can copy them into one.

## The idea

**A permission is separate from a title.** What someone may do is their role's permissions plus any extra permissions given to them personally:

> Treasurer (role) + "Invite members" (extra, only for this person)

Change the role, and everyone holding it changes. Give an extra permission, and only that person changes; their title stays the same.

**Collecting is a permission, not a role.** So it does not have to be the treasurer. There are three levels:

| Level | Permission | Contributors they see | Can do |
|---|---|---|---|
| Collect | `contributions.collect` (new) | Only their own people | Share a link, add, import and edit their own people, accept their pledges |
| Oversee | `contributions.view` | Everyone, grouped by member | Look only |
| Handle money | `contributions.record` | Everyone, grouped by member | Everything, including payments and moving people between members |

The owner and Chairperson have all three, so they hold the bigger picture. The treasurer does too, because someone who records money must see everyone who pays.

## Decisions needed

| # | Question | Recommendation | Why | Answer |
|---|---|---|---|---|
| 1 | Does the treasurer see everyone, or only their own people? | Everyone, but the page opens on "My people" | They record money from all sides. Opening on their own people avoids the confusion | As recommended |
| 2 | Who gets a link by default? | Chairperson, Treasurer and Committee. Others get it as an extra permission | These roles deal with contributions today. Secretary and Member stay out of money unless you say so | As recommended |
| 3 | Should the Committee role stop seeing everyone's contributions? | Yes: only their own people. Applies to existing events too | Otherwise "only see your own side" is not true for the main people collecting. No current member has this role | As recommended |
| 4 | Can a collector record money received? | No, only the treasurer level. The collector sees who has paid | One person answers for the cash. You can still give a collector the permission, but then they see everyone | As recommended |
| 5 | Does a pledge from the link count at once? | No: it waits until the collector accepts it | Anyone with the link can type any name and any amount. One tap keeps jokes and mistakes out of the totals | As recommended |
| 6 | What if one person pledges through two members? | They stay with the first member, and the overseer can move them | Counting one person twice would make the totals wrong | As recommended |
| 7 | Who can change roles and give extra permissions? | The owner and anyone with `roles.manage` (the Chairperson). Nobody can give a permission they lack, or change their own extras | Keeps the rule in `docs/decisions.md` that nobody grants more than they hold | As recommended |
| 8 | Build this before Budget? | Yes | It decides how money comes in, and permissions get harder to change with every feature added | As recommended |

## Proposed change

### Data

- `Membership.extraPermissions`: list of permission keys, empty by default.
- `Contributor.collectorId`: the member whose person this is. Empty means "Not assigned", which only overseers see.
- `PledgeLink`: event, member, a random code, and when it was turned off. One working link per member per event.
- `PledgeRequest`: what someone typed on the public page (name, phone, amount, time), its link, and `waiting`, `accepted` or `declined`. Kept apart from `Contributor`, so a stranger can never change a real record.

Unlike an invite, the link's code is stored readable, so a member can copy it again any day. That is safe because it opens only an empty form: it shows no data and gives no access. It can be turned off or replaced.

### Permissions

One function works out a member's permissions (role plus extras) and replaces the six hand-built copies. A second one turns those permissions into a filter: everyone, only mine, or nothing. Every contributor list, search, count, total, detail page and action uses that filter.

| Role | Today | After (new and existing events) |
|---|---|---|
| Owner | Everything | Everything |
| Chairperson | Sees and records all | Same, plus own link |
| Treasurer | Sees and records all | Same, plus own link |
| Committee | Sees all, records nothing | **Own people only**, with own link |
| Secretary | No contributions | Same |
| Member | No contributions | Same |

- `contributions.record` always comes with `contributions.view`; the screens add it by themselves.
- The migration changes only roles that still have their exact default permissions, so it never overwrites a choice someone made.
- A Secretary still cannot invite a Committee member, because they lack `contributions.collect`.

### Screens

- **Committee, Members tab:** "Permissions" on each member, in plain words, showing which come from the role and which are personal. A badge marks members with extras.
- **Committee, Roles tab:** edit what a role allows, with "This changes N members" before saving. Only permissions that do something today are offered.
- **Contributors:** collectors see only their people. Overseers get tabs: My people, Everyone, By member.
- **By member:** a table with each member's people, pledged, received and still expected, plus a "Not assigned" row. Its totals equal the dashboard's.
- **My link:** copy, send on WhatsApp, turn off, replace.
- **Waiting pledges:** accept, or decline. If the phone is already on their list, accepting updates that pledge, and the old and new amounts are shown first.
- **Import:** paste rows from Excel or Google Sheets, or choose a CSV file. A preview shows what will be added and what is wrong with each bad row before anything is saved.
- **Public page `/p/<code>`:** event name, the member's name, and a form for name, phone and amount. It then says thank you. Turned off or wrong link: "This link isn't working. Ask the person who sent it."
- **Dashboard:** collectors see figures for their own people, labelled that way.

## Risks

| Risk | Prevention |
|---|---|
| **A collector sees another member's people** through a list, search, count, total or typed address. The biggest risk, because every contributor query changes | One shared filter, and a test for each way in with two collectors side by side |
| One of the six places is missed, so an extra permission works on one screen and not another | One function, and no page or action reads `role.permissions` for access by itself |
| Someone removed and invited back regains old extra permissions | Joining again clears them, with a test |
| Someone gives themselves more access | The server checks decision 7, for roles and extras |
| The Chairperson locks everyone out of role editing | You cannot remove `roles.manage` from your own role. The owner always passes |
| Fake or joke pledges | They wait for acceptance. Each link has a limit on waiting pledges and on how many arrive per hour, plus a hidden field that catches simple bots |
| The public page reveals who is contributing | It always gives the same thank you, even when the phone is already known |
| Two members claim the same person | The second is told the person is already on another member's list, without a name. An overseer sorts it out |
| A bad import fills the list with mistakes | Preview first, at most 500 rows, and existing people are skipped, never overwritten |
| A member leaves | Their link stops. Their people stay, and an overseer moves them |

**A link works for the public only when myknot is online.** Today it runs only on this computer. Everything here can be built and tested now, but supporters can use the links only after deployment, which is in phase 7 together with login rate limiting.

## Out of scope

- Paying online. The page collects promises, not money.
- Tracking cash a collector holds before it reaches the treasurer.
- Taking a permission away from one person while their role still has it. Extras only add; move them to another role instead.
- Creating, renaming or deleting roles (stays in phase 7).
- Removing members (Unscheduled in the roadmap).
- Messages or reminders to supporters, and checking their phone with a code.
- Reading `.xlsx` files directly. Pasting from Excel works without a new dependency.

## Acceptance checks

Permissions:
- [x] An extra permission works on every screen and action, and the member's role name does not change
- [x] Changing a role changes everyone with that role, and nobody else
- [x] A non-owner cannot give a permission they lack, or change their own extras
- [x] A Secretary cannot open role editing or call its actions
- [x] Someone who left and rejoins has no extra permissions

Own side:
- [x] A collector cannot see, search, count, open, edit or delete another member's contributor
- [x] A collector's dashboard shows only their own figures
- [x] A collector cannot record or void a payment
- [x] The By member totals equal the dashboard totals, including "Not assigned"
- [x] Existing events get the new defaults, and a role someone changed is left alone

Links:
- [x] Someone without an account can pledge on a phone, and it reaches the right member
- [x] A waiting pledge does not change any total until accepted
- [x] A phone already in the event gets the same thank you as a new one
- [x] A link that was turned off accepts nothing
- [x] A flood of pledges through one link is stopped

Import:
- [x] Numbers typed as 0…, 255… or +255… import as the same person
- [x] Bad and repeated rows are listed, and existing people are not changed
- [x] Imported people belong to the member who imported them

## Slices

### Slice 1: Extra permissions for one person

- **Result:** the owner gives one member a permission, and their role stays the same.
- **Touches:** `Membership`, `lib/permissions.ts`, `lib/events.ts`, the six places above, rejoining, Members tab.
- **Checks:** extras work everywhere, limits on giving, rejoining.
- **Status:** done (2026-12-27)

### Slice 2: Change what a role allows

- **Result:** editing a role changes everyone who has it.
- **Touches:** a role action, Roles tab.
- **Checks:** role change, limits, Secretary refused.
- **Status:** done (2026-12-27)

### Slice 3: My people

- **Result:** collectors see and manage only their own contributors.
- **Touches:** `Contributor.collectorId`, the new permission, the default roles and their migration, every contributor and payment query, dashboard.
- **Checks:** every "own side" check except By member.
- **Status:** done (2026-12-27)

### Slice 4: The bigger picture

- **Result:** overseers see what each member brought in, and can move people between members.
- **Touches:** contributor tabs, By member table, reassign action.
- **Checks:** totals match, collectors cannot open it or move people.
- **Status:** done (2026-12-27)

### Slice 5: Pledge links

- **Result:** a supporter pledges on their own, and the right member accepts it.
- **Touches:** `PledgeLink`, `PledgeRequest`, `/p/<code>`, My link, Waiting pledges.
- **Checks:** every "Links" check.
- **Status:** done (2026-12-27)

### Slice 6: Import

- **Result:** a member brings in a list they already have.
- **Touches:** a row reader in `lib/`, an import action, the preview dialog.
- **Checks:** every "Import" check.
- **Status:** done (2026-12-27)

## Build notes

Filled in while building: surprises, and changes from the plan.

Slice 1:
- A permission someone lacks can be neither given nor taken away. The plan only said "given".
- "Handle contributions and money" brings "See contributions" with it wherever permissions are read, not only on the screen. So a role or person can never end up able to record but not see.
- A personal permission that the role also covers is kept, and hidden behind the role. It shows again if the role loses it.
- Each permission offered is listed in `PERMISSION_CHOICES` in `lib/permissions.ts`.
- Everyone in the event can see who has extra permissions, as they can already see roles.

Slice 2:
- The owner asked to call these permissions, not powers. Renamed in screens, code and docs, including slice 1.
- Roles and members share one checklist, `components/committee/permissions-checklist.tsx`.
- The Roles tab lists what each role allows, for everyone in the event.
- Permissions not offered on screen, like `budget.manage`, are kept when a role is saved. Saving also puts the list in the order of `PERMISSIONS`, so slice 3's migration must compare permissions without looking at their order.
- Member counts on the Roles tab now leave out people who left.

Slice 3:
- Whoever adds a contributor becomes their collector, if they collect. Someone who only handles money adds them as "Not assigned". Contributors from before this slice are not assigned either, until slice 4 can move them.
- Seeing everyone and changing everyone are separate: a collector who is also allowed to see everyone still changes only their own people.
- The queries take the scope as a required argument, so leaving it out does not compile.
- When a phone is taken by someone the collector can't see, they are told it is already in the event, not by whom. One person per event makes this unavoidable.
- The permission windows ran off short phone screens with five choices, so they scroll now.
- "See contributions" is now called "See everyone's contributions".

Slice 4:
- Tabs live in the address (`?view=`), so refresh, back, search and paging keep them. Someone who sees everyone but doesn't collect has no "My people" tab.
- By member has a row for every member who may collect, even with nobody yet, and keeps a row for someone who left or stopped collecting, marked "No longer collects". Their people stay with them until someone moves them.
- People can only be moved to an active member who may collect, or to "Not assigned". Only those who handle money can move them.
- A name in By member opens that member's people.

Slice 5:
- Name, phone and amount are all required on the public page. The phone is what tells two people apart.
- A link stops at 200 waiting pledges or 60 in an hour. The numbers are in `lib/pledges.ts`. Someone could still fill one link on purpose; the member can replace it. Limits per visitor belong with login rate limiting in phase 7.
- Pledges waiting for a member are on My people. Someone who handles money sees everyone's on the Everyone tab and can accept them too, which also covers a member who left. The person always goes to the member whose link it was.
- Accepting for a phone already on the list changes only the amount, not the name, and only if the amount on screen is still right. If the person is another member's, a collector can only decline.
- A link checks on every use that its member is still active and may collect. If they rejoin, the same link works again.
- The same form sent twice is kept once while it waits.
- Declined pledges are kept in the database, but no screen shows them.

Slice 6:
- Good rows are added and the rest left out, rather than refusing the whole list. Importing the corrected list again skips everyone already added.
- Without a phone, only the name tells people apart. So a row without a phone is skipped if someone the member can see has that name, or importing twice would add everyone twice.
- Columns are found by their titles, in English or Swahili, also below a heading. Without titles the order is name, phone, pledge. Columns not used are named in the preview.
- An amount like 50,000 without quotes in a CSV file is reported, not read as 50. A "Total" row is reported, not added as a person.
- The form and the import share their rules in `lib/contributor-input.ts`.

Closing review (2026-12-27):
- Every acceptance check passed again, by test, and by opening each page as each role with two collectors side by side. The page source was searched too, not only what shows.
- Fixed: the invite window suggested the default role even when a changed role put it beyond what the inviter may give, so sending was refused. It now suggests one they can give.
