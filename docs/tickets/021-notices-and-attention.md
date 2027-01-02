# 021: Notices, milestones and what needs attention

- **Status:** done (no owner review)
- **Phase:** Refinement: R4, R24
- **Created:** 2027-01-02

## Problem

A member only learns of a new pledge or payment by looking for it. Nothing says what is waiting to be done.

## What exists today

The history (017) keeps every pledge and payment with who did it. Messages keep whether they failed.

## Decisions needed

| # | Question | Recommendation | Why | Answer |
|---|---|---|---|---|
| 1 | Where do notices come from? | The history, read by what each member may see, without what they did themselves | Nothing to keep twice, and access is checked when it is read | As recommended (chosen by Claude) |
| 2 | Do notices need a permission? | No. Someone sees notices about the people and payments they can see anyway | It tells nothing new | As recommended (chosen by Claude) |
| 3 | Who sees that a share of the goal was reached? | Those who see the event's totals | It tells how much was collected | As recommended (chosen by Claude) |
| 4 | Is a share announced again after a payment was voided? | No, once each. Changing the goal starts again without announcing what was already reached | No false alarms | As recommended (chosen by Claude) |
| 5 | Who sees "Needs attention" and "Latest" on the dashboard? | A permission for each, in no default role; the owner gives them | As for the other dashboard cards | As recommended (chosen by Claude) |
| 6 | What is an overdue pledge? | One not fully paid after the last day to contribute | There is no date for each pledge | As recommended (chosen by Claude) |

## Proposed change

- **Data:** `Membership.noticesSeenAt`, `Event.goalShare`.
- **Permissions:** `see_attention`, `see_latest`.
- **Screens:** a bell on every page with the number of new notices, a Notices page, two cards on the dashboard, and "Still owes" as a filter for contributors.

## Risks

The bell counts again when a page opens or the window is looked at again, not the second something happens.

## Out of scope

Notices by SMS or on a closed phone.

## Acceptance checks

- [x] A pledge or payment by someone else shows as new, until the Notices page was opened
- [x] Nobody gets a notice about people or payments they may not see
- [x] 25, 50, 75 and 100% of the goal are announced once each
- [x] Overdue pledges, guests not yet asked and failed messages are counted for what the member may see, and open the right list
- [x] The two cards show only with their permission

## Build notes

- The notices are in `lib/notices.ts` and the goal in `lib/goal.ts`. A quarter is announced after the payment is saved, so two payments at once count both.
- Several quarters reached by one payment are one notice, about the highest.
- The migration marks what existing events already reached, so no old news comes.
- The number on the bell was checked by tests. In the browser the bell was seen without new notices.
