# 001: Contributors and pledges

- **Status:** done (2026-12-27, approved 2026-12-26)
- **Phase:** 2
- **Created:** 2026-12-26

Status moves `draft` → `approved` → `in progress` → `done`. Only the owner approves.

## Problem

A committee needs to know who is supporting the event and how much each person promised. myknot has a Contributors page, but it stores nothing, so the list has to live somewhere else.

Afterwards, the people handling money can add a contributor with a pledge, correct it, and see the total promised.

## What exists today

Verified in the code:

- `app/e/[slug]/contributors/page.tsx` is a placeholder. It checks membership but no permission, so every member can open it.
- `app/e/[slug]/page.tsx` shows a fixed `0` contributors and an "Add contributors" step that is always marked "Soon".
- `components/event/nav.ts` shows the Contributors link to every member.
- There is no contributor, pledge or payment table.
- `contributions.view` and `contributions.record` exist in `lib/permissions.ts` but nothing checks them. By default:

| Role | View | Record |
|---|---|---|
| Owner (any role) | yes | yes |
| Chairperson | yes | yes |
| Treasurer | yes | yes |
| Committee | yes | no |
| Secretary | **no** | no |
| Member | **no** | no |

These permissions are already saved on the roles of existing events, so using them as they are needs no data migration.

## Decisions needed

| # | Question | Recommendation | Why | Answer |
|---|---|---|---|---|
| 1 | Does a contributor need a myknot account? | No, just a name and an optional phone | Most supporters won't sign up, and the committee must be able to list them | As recommended |
| 2 | Who can see the list and amounts? | Only roles with `contributions.view` | Pledges are sensitive. This means Secretary and Member can't see them | As recommended |
| 3 | One pledge per contributor, or several? | One, which can be edited | Simple, and matches "what did they promise?". Several pledges would need their own table | As recommended |
| 4 | Which currency? | Tanzanian shillings only, whole amounts | Matches the default phone country. More currencies would complicate every total | As recommended |
| 5 | Can the same phone appear twice in one event? | No | Prevents the same person being counted twice. Contributors without a phone are not checked | As recommended |

## Proposed change

Follows the answers above.

- **Data:** a new `Contributor` table with `id`, `eventId`, `name`, `phone` (optional, normalized), `pledgeAmount` (whole number, 0 when nothing is promised yet), `createdById`, `createdAt` and `updatedAt`. Unique on `eventId` + `phone`; Postgres allows many rows with no phone. Payments come in phase 3 as a separate table.
- **Permissions:** `contributions.view` to see anything; `contributions.record` to add, edit or delete. No new keys.
- **Screens:**
  - Contributors page: total pledged, table, and an "Add contributor" dialog like the invite dialog.
  - Empty state with the add button for those who can record.
  - Without view access: no navigation link, no dashboard figures, and a 404 on the page.
  - Dashboard: real count, and the "Add contributors" step works.

## Risks

- **Leaking amounts.** Check permission before querying, on the page and the dashboard.
- **Changing another event's data.** Filter every edit and delete by `eventId` as well as `id`.
- **Wrong amounts.** Accept `50,000` and `50000`; reject negatives, decimals and text. Set an upper limit that fits the column.
- **Deleting history.** Safe now, but once payments exist a contributor who has paid must not be deletable. Phase 3 must handle this.

## Out of scope

Recording payments, balances, reminders, importing from a spreadsheet, exporting, and contributors signing in.

## Acceptance checks

- [x] A Treasurer adds a contributor with a pledge and sees it in the list and the total
- [x] An invalid name, phone or amount shows an error and keeps what was typed
- [x] The same phone, typed in a different format, is refused within one event and allowed in another
- [x] A Treasurer can edit and delete a contributor, and the total updates
- [x] A Committee member sees the list but no add, edit or delete buttons
- [x] A Committee member cannot add a contributor by calling the action directly
- [x] A Member sees no link or figures and gets a 404 on the page
- [x] Nobody can edit or delete another event's contributor by using its id

## Slices

Phase 1 comes first, so the "cannot" checks can be automated tests.

### Slice 1: Add and list contributors

- **Result:** a Treasurer adds contributors and sees the list and total. Roles without access see nothing.
- **Touches:** schema and migration, `lib/contributors.ts`, `app/actions/contributors.ts`, the contributors page, an add dialog, navigation
- **Checks:** 1, 2, 3, 5, 6, and the link and page parts of 7
- **Status:** done (2026-12-27)

### Slice 2: Edit and delete

- **Result:** mistakes can be corrected.
- **Touches:** the same action file, row actions, a delete confirmation
- **Checks:** 4, 8, and 5 again for the new buttons
- **Status:** done (2026-12-27)

### Slice 3: Dashboard

- **Result:** the dashboard shows real figures, and the getting started step completes.
- **Touches:** `app/e/[slug]/page.tsx`
- **Checks:** the figures part of 7
- **Status:** done (2026-12-27)

## Build notes

Slice 1:

- The 404 for people without access is Next.js's standard page, the same as for non-members. The page has already started streaming, so the HTTP status is 200, but no contributor data is sent.
- `createdById` becomes empty if that user is deleted, so the contributor is kept.
- Amounts go up to TZS 1,000,000,000 each. Commas are accepted only as thousands separators.
- Running servers must be restarted after a migration, or they keep the old database client.

Slice 2:

- Check 5 was checked again: a Committee member sees no add, edit or delete buttons.
- Editing someone who was just deleted shows a message instead of failing silently. Deleting them twice is harmless.
- Edit and delete refuse an id that is not text. Otherwise a crafted request could send a database query in its place and change every contributor in the event at once.
- `revokeInvitation` does not have that id check. A crafted request there could only revoke pending invites in the sender's own event, which they are already allowed to do.
- Two people editing the same contributor at once: the last save wins.
- Deleting is permanent and leaves no history. Phase 3 must stop it for anyone who has paid, as noted under Risks.

Slice 3:

- The figures come from `lib/dashboard.ts`, which does not query contributions for members who may not see them. The total pledged is shown under the count.
- The "Add contributors" step is a link only for members who can record. A Committee member sees it as progress; Secretaries and Members don't see it.
- The older "Invite your committee" step is still shown and linked for members who cannot invite. It is under "Unscheduled" in the roadmap.

Closing review (2026-12-27):

- Every acceptance check was verified again: by the tests from a fresh clone with a new test database, and in the browser as Treasurer, Committee and Member.
- All five contributor queries are limited to one event, and all three actions check session, membership and permission.
- **Found and fixed:** on a phone, the pledge was cut off and the edit and delete menu was off-screen. The number now sits under the name on small screens, and long names wrap.
- Found, not caused by this ticket: a loading error in the sidebar on phones, and the committee table being too wide for them. Both are under "Unscheduled" in the roadmap.
