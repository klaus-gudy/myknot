# 020: Family and group pledges

- **Status:** done (no owner review)
- **Phase:** Refinement: R15
- **Created:** 2027-01-01

## Problem

A family often pledges one amount together. Today it has to be typed as one person's pledge, or guessed for each.

## What exists today

Groups (019) with people in them. Every pledge belongs to one person, and every total adds up people.

## Decisions needed

| # | Question | Recommendation | Why | Answer |
|---|---|---|---|---|
| 1 | Is the group's pledge an amount of its own? | No. It is always what its people pledged together, and one person who answers for the group holds the part nobody else took | It can't be counted twice, or say something else than its people | As recommended (chosen by Claude) |
| 2 | Who may set it? | Whoever manages groups and may edit everyone whose pledge changes | It changes people's pledges | As recommended (chosen by Claude) |
| 3 | Does it need a reason? | Yes, once someone's pledge that was there changes | Same as for one person | As recommended (chosen by Claude) |
| 4 | Who may put people in a group? | Whoever may edit them | Same as in the person's form | As recommended (chosen by Claude) |
| 5 | Money from the whole family at once? | Recorded for the person who answers for it | A payment has one payer | As recommended (chosen by Claude) |

## Proposed change

- **Data:** `Group.responsibleId`.
- **Permissions:** none new.
- **Screens:** a page for each group: its people, add and remove them, set the pledge and split it.

## Risks

Someone in the family changes their pledge later. The family's pledge then changes with it, and the history says why.

## Out of scope

Spreading one payment over several people.

## Acceptance checks

- [x] A pledge can be set for a group and split, and the parts always add up to it
- [x] The event's totals change by exactly the difference
- [x] Parts above the total are refused
- [x] Nobody can change the pledge of someone they may not edit, or of someone outside the group
- [x] People can be added to a group and taken out, and nobody can add another event's people
- [x] Every changed pledge is in the history with the reason

## Build notes

- The page of a group needs the sight of everyone, since its people can belong to any member.
- Whoever answers for a group and leaves it no longer does. The group's pledge is then what the others pledged.
- Saving a split was checked by tests. In the browser the form was opened and filled in, not saved.
