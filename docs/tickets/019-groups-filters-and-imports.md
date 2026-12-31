# 019: Groups, filters, imports and deactivating

- **Status:** done (no owner review)
- **Phase:** Refinement: R5, R8, R9, R10, R11
- **Created:** 2027-01-01

## Problem

People can only be told apart by who collects from them. Family can't be seen apart from colleagues, and nobody can list just those who haven't paid. An Excel file has to be copied by hand, someone already on the list is always skipped, and someone who paid once can never leave the list.

## What exists today

Contributors and Guests share `readPeoplePage`. `planImport` skips everyone already there, except to fill in a missing pledge. Deleting is refused once someone has payments.

## Decisions needed

| # | Question | Recommendation | Why | Answer |
|---|---|---|---|---|
| 1 | How many groups can someone be in? | One | Totals by group then add up to the event's totals | As recommended (chosen by Claude) |
| 2 | Who makes groups? | New permission "Manage groups", given to no role. Whoever may edit someone can choose their group | The names are shared by everyone | As recommended (chosen by Claude) |
| 3 | Where are totals by group? | On the dashboard, with their own permission, given to no role | Same as totals by member | As recommended (chosen by Claude) |
| 4 | What does deactivating do? | They leave the lists and get no messages. Money already counted stays counted | Hiding someone must not change the event's money | As recommended (chosen by Claude) |
| 5 | Who may deactivate? | Whoever may edit the person | It can be undone | As recommended (chosen by Claude) |
| 6 | Someone inactive pledges through a link? | They become active again | They said so themselves | As recommended (chosen by Claude) |
| 7 | What happens to someone already there, in an import? | Skipped, unless the member chooses update or add anyway, for each or for all | Nothing is merged silently | As recommended (chosen by Claude) |
| 8 | Two people with one phone? | Not possible. "Add anyway" is only for the same name | The phone connects a person to their pledge | As recommended (chosen by Claude) |

## Proposed change

- **Data:** `Group`; `Contributor.groupId` and `inactiveAt`.
- **Permissions:** `manage_groups`, `see_group_totals`. No default role has them.
- **Screens:** Groups page; group in the person form; group and status filters; import from Excel with a choice of columns and of what to do with duplicates.

## Slices

1. Groups, filters and deactivating
2. Imports

## Risks

An update that overwrites what someone else just changed. The update names the pledge it saw, and does nothing if it is another by then.

## Out of scope

Several groups for one person. Family pledges (020). Importing old .xls files.

## Acceptance checks

- [x] A group can be added, renamed and deleted by those who may, and its people stay
- [x] Nobody can put someone in another event's group
- [x] Totals by group add up to the event's totals
- [x] Contributors can be narrowed by group and payment status, guests by group and invitation
- [x] Payment status can't be used by those who may not see payments
- [x] Someone inactive is off the lists, gets no message, still counts, and can come back
- [x] An Excel file is read, and the columns can be chosen
- [x] Duplicates are skipped, updated or added as chosen, and only with people the member may change

## Build notes

- Excel files are read in the browser with `read-excel-file`. Only the cells are sent, as text, and the server reads that again.
- A missing pledge is filled in without asking only when the phone is the same. By name alone nothing happens until someone chooses.
- What the list leaves empty is never taken away from someone.
- Groups page, the group totals and the group filter all open for someone in an archived event too, to read.
