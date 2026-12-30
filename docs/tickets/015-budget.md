# 015: Budget

- **Status:** done (no owner review)
- **Phase:** 5
- **Created:** 2026-12-30

Status moves `draft` → `approved` → `in progress` → `done`. Claude approves its own tickets; answers it chose are marked "(chosen by Claude)".

## Problem

The committee knows what comes in: pledges, payments and a goal. What the wedding costs, and what has been spent, is in a notebook or in one person's head. Nobody can answer "do we still have enough for the caterer?".

The owner asked to start this, with permissions of its own.

## What exists today

Verified in the code:

- No table, page or action for planned costs or spending.
- `manage_budget` is stored in every Chairperson and Treasurer role, but nothing checks it and the Roles page doesn't offer it.
- `manage_event` is checked (Wedding details, follow-up reminders) but isn't offered on the Roles page either, so nobody can give it or take it away.
- `Event.target` is the contribution goal. It shows on the dashboard. It is money coming in, so it is not the budget.
- Payments are recorded with an amount only, never change, and are voided with a reason (`app/actions/payments.ts`). `submissionId` stops a form from saving twice.
- What the whole event collected is behind `see_all_totals`. By default only the owner has it. The Treasurer doesn't.

Assumed: a wedding has tens of budget items, not hundreds, so the list needs no pages or search.

## Decisions needed

| # | Question | Recommendation | Why | Answer |
|---|---|---|---|---|
| 1 | Which permissions? | Four: see the budget, change what is planned (`manage_budget`, kept), record spending, void spending | The same split as payments. Someone who buys things can record it without changing the plan | As recommended; that it has its own is the owner's (split chosen by Claude) |
| 2 | Who has them at first? | Chairperson and Treasurer have all four; the others none | They already have `manage_budget`. Costs are often private | As recommended (chosen by Claude) |
| 3 | Events that exist | Whoever has `manage_budget`, by role or personally, gets the other three too | Its name promised all of it | As recommended (chosen by Claude) |
| 4 | Does seeing the budget show what was collected? | No. That part shows only with `see_all_totals` | Otherwise the budget would be a way around the permission for totals | As recommended (chosen by Claude) |
| 5 | What is asked for spending? | The item, the amount, and optionally what it was for. The time is now | Like payments, where the owner removed the rest | As recommended (chosen by Claude) |
| 6 | Correcting spending | Void with a reason. It stays, crossed out | Like payments; money history is never lost | As recommended (chosen by Claude) |
| 7 | Deleting an item | Only while nothing was ever recorded for it, also nothing voided | Like someone who has paid | As recommended (chosen by Claude) |
| 8 | Spending more than planned | Allowed, and shown in red | It happens, and refusing would hide it | As recommended (chosen by Claude) |
| 9 | What is "still to pay"? | For each item, planned minus spent, never less than 0 | An item that went over must not make another look paid | As recommended (chosen by Claude) |

## Proposed change

- **Data:** `BudgetItem` (event, name, planned amount) and `Expense` (event, item, amount, what for, who recorded it and when, voided by whom and why). An item's name is unique in its event, whatever the capitals. The database refuses amounts below 1.
- **Permissions:** `see_budget`, `manage_budget`, `record_spending`, `void_spending`, in a "Budget" module on the Roles page. The last three come with the first. `manage_event` is offered too, in an "Event" module.
- **Screens:**
  - **Budget** in the menu, for `see_budget`: planned, spent, still to pay and, when it happens, over the plan. Under it one compact row for each item, with a three-dot menu.
  - With `see_all_totals` too: a card that says whether the money in hand (collected minus spent) covers what is still to pay, and if not, whether the unpaid pledges would.
  - **An item's page:** its amounts and its spending, with who recorded it. Voiding is in a red three-dot menu.
  - Empty: "No budget yet" with a button for those who may add. No access: 404.

## Risks

- **The budget reveals the event's collections** to someone without `see_all_totals`. The server doesn't ask for them then, so nothing reaches the browser. Tested.
- **An item or expense of another event** is reached by its id. Every query has the `eventId`, and the item is looked up in the event before spending is saved. Tested.
- **Saved twice** after a double tap: `submissionId`, as for payments.
- **Giving more than one has:** nobody can hand out a role with permissions they lack. Chairpersons without the new ones couldn't invite a Treasurer or Chairperson any more, so the migration adds them to both.

## Out of scope

Suppliers with accounts, contracts, approval steps, photos of receipts, dates when something has to be paid, other currencies, exporting, SMS about spending, and a card on the dashboard.

## Acceptance checks

- [x] 1. Someone who may change the budget adds, edits and deletes items; a double name and a wrong amount are refused.
- [x] 2. Recording spending changes spent and still to pay, for the item and in all.
- [x] 3. The same form sent twice saves one expense.
- [x] 4. Voided spending stays with its reason, counts for nothing, and can't be voided again.
- [x] 5. An item with spending, also voided, cannot be deleted.
- [x] 6. An item over its plan shows in red, and doesn't lower what others still need.
- [x] 7. The card compares money in hand with what is still to pay, and cannot be seen without `see_all_totals`.
- [x] 8. Someone without `see_budget` has no menu item and gets a 404, and cannot use any of the actions. Each action needs its own permission.
- [x] 9. Nobody can read or change another event's items or spending.
- [x] 10. Roles offers the four budget permissions and "Manage the event". Existing Chairpersons and Treasurers have the four.
- [x] 11. Everything fits a phone (375px).

## Slices

### Slice 1: Items and permissions

- **Result:** the committee writes down what it plans to pay for.
- **Touches:** schema, two migrations, `lib/permissions.ts`, `lib/budget.ts`, `app/actions/budget.ts`, the Budget page, menu
- **Checks:** 1, 8, 9, 10
- **Status:** done

### Slice 2: Spending

- **Result:** spending is recorded for an item, and voided when wrong.
- **Touches:** `app/actions/budget.ts`, the item's page, dialogs
- **Checks:** 2 to 6
- **Status:** done

### Slice 3: Is there enough?

- **Result:** the committee sees whether the money covers what is left to pay.
- **Touches:** `lib/budget.ts`, the Budget page, demo data
- **Checks:** 7, 11
- **Status:** done

## Build notes

- All three slices were built together, as the pages share the same code.
- The dialog that voids is now one for payments and spending (`components/void-menu.tsx`).
- `Expense.itemId` uses `NoAction`, not `Restrict` as payments do. It refuses to delete an item with spending just the same.
- Four older tests used `manage_budget` as the example of a permission nothing uses. They now use `manage_tasks`.
- Roles that an owner made or changed, and that lack `manage_budget`, got nothing. The owner adds it under Roles.
- "Money in hand" is collected minus spent. Money that didn't come through contributions, such as the family's own, isn't in it, so spending that money makes it look lower than it is.
- The time spending was recorded is kept, not the day it was paid.

- **After the owner saw it:** the cards moved from the Budget page to the dashboard, with a permission of their own, `see_budget_totals`. It works without `see_budget`: then someone sees the totals but not the items. Whoever could see the budget got it, so nobody lost the cards. Without budget items there are no cards. This replaces "a card on the dashboard" under Out of scope, and where the screens above put the cards.

Checked in the browser on the demo event: the empty page, adding, a double name, a wrong amount, spending with a corrected amount, going over, voiding, 375px, the Treasurer (no collected money on the page or in what is sent), a member without permission (page not found), and the role's page. Deleting an item was checked by tests only. The records it left were removed.
