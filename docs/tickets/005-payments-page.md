# 005: A page for payments, tied to pledges

- **Status:** done (approved and closed 2026-12-27)
- **Phase:** 4b
- **Created:** 2026-12-27

Status moves `draft` → `approved` → `in progress` → `done`. Only the owner approves.

## Problem

Payments can only be seen one person at a time.

- **The treasurer** cannot see the latest payments, or look up an M-Pesa code without knowing whose it is. To record money they must first find the person, open their page, and record it there.
- **The member collecting** must open each of their people to see who has just paid.
- **Anyone reading the contributors list** sees what a person pledged and still owes, but not what they paid.

Afterwards, all payments are in one list, each shown beside the pledge it goes towards, and each side leads to the other.

## What exists today

Checked in the code and the development database on 2026-12-27:

- A payment belongs to a contributor, and a contributor has one pledge (`prisma/schema.prisma`). So every payment already leads to exactly one pledge. Nothing needs to be added to the data.
- Payments are shown only on `app/e/[slug]/contributors/[contributorId]/page.tsx`, unpaged, with "Record payment" and "Void".
- `lib/contributors.ts` already works out each person's paid amount, but the contributors list shows only the pledge and the balance.
- `lib/contributor-access.ts` decides whose contributors a member may see. A collector already sees the payments of their own people, on each person's page.
- `recordPayment` and `voidPayment` check the event and `contributions.record` themselves, whichever screen calls them.
- Search, paging and page size are shared (`lib/list-params.ts`, `ListSearch`, `ListFooter`).
- Base UI, already installed, has a combobox for picking a person. No new dependency.
- 4 events, 1 contributor and no payments.

Confirmed by the owner with the approval: "reference" means that pledges and payments show and link to each other, not that each gets a printed number.

Assumed, not confirmed:

- An event has hundreds of payments, not tens of thousands.

## Decisions needed

| # | Question | Recommendation | Why | Answer |
|---|---|---|---|---|
| 1 | Who can open the Payments page? | Whoever can open Contributors. A collector sees only payments from their own people; those who see everyone see all | The same rule as today, so nobody learns anything new. A collector can thank people who paid and remind those who haven't | As recommended |
| 2 | What does the page open on for a treasurer who also collects? | All payments, with a "Collected by" column and no tabs | They answer for all the money. "My people" makes sense for who to ask, less for what arrived | As recommended |
| 3 | What is shown of the pledge beside each payment? | Where the person stands now: "150,000 of 200,000 paid" | It stays right after a void or a changed pledge. "Left after this payment" would need rewriting history each time | As recommended |
| 4 | Where can a payment be recorded? | On the Payments page by choosing the person, in the menu of the contributors list, and on the person's page as today | The treasurer usually starts from the money that arrived, not from the person | As recommended |
| 5 | Do voided payments show in the list? | Yes, crossed out with the reason, as on the person's page | Hiding them would hide a correction from those checking the money | As recommended |

## Proposed change

- **Data:** none. No migration.
- **Permissions:** no new ones.

| Role | Sees on Payments | Record and void |
|---|---|---|
| Owner, Chairperson, Treasurer | All payments | yes |
| Committee | Payments from their own people | no |
| Secretary, Member | No page and no menu item | no |

Extra permissions count as everywhere else. This is the same for existing events.

- **Payments page** (`/e/<event>/payments`, in the menu under Contributors), a table, latest day first:
  - Received: the day, with the time it was recorded.
  - Contributor: a link to their page, with "150,000 of 200,000 paid", "Paid in full", "20,000 extra" or "No pledge".
  - Collected by: only for those who see everyone.
  - Method and reference, who recorded it, the amount, and "Void".
  - Search by name, phone or reference. Pages and page size as on Contributors.
  - No summary cards: the totals stay on the dashboard, as decided for lists.
  - Empty: "No payments yet". A collector is told that the treasurer records them. Without access: the usual "not found".
- **Record payment on that page:** search and choose the person first. Their phone, pledge and what they still owe show before saving, so two people with the same name aren't mixed up.
- **Contributors list:** a "Paid" column, and "Record payment" in the row menu for those who may.
- **Dashboard:** "Received" leads to Payments.

## Risks

| Risk | Prevention |
|---|---|
| **A collector sees payments from another member's people**, in the list, a search, a count or a page number. The biggest risk | The query starts from the shared contributor filter, which the code must be given to compile. Tests with two collectors side by side |
| The payment is recorded for the wrong person, because the form no longer starts from their page | Phone, pledge and balance show for the person chosen. A wrong one can be voided |
| The person picker shows contributors to someone who may not record | The server checks `contributions.record` for the search too |
| Paid amounts differ between the list, the person's page and the dashboard | All use `sumPaid` and `balanceOf` in `lib/payments.ts`; a test compares them |
| A payment shows twice or is missed between pages when many share a day | Sort by day, then time recorded, then id |
| A long list becomes slow | The database searches and pages it; only the shown people's payments are added up |

## Out of scope

- Payment or pledge numbers, receipts and printing.
- Filters by date or method, and totals for a period. Worth its own ticket if searching isn't enough.
- Importing payments, exporting to Excel, and reading M-Pesa messages.
- Several pledges per person, or instalment plans.
- Editing a payment. A wrong one is voided and recorded again (ticket 003).

## Acceptance checks

Payments page:
- [x] 1. A Treasurer sees every payment in the event once across the pages, latest first, with day, person, method, reference, who recorded it and amount
- [x] 2. Searching a name, a phone typed as 0…, 255… or +255…, or part of a reference finds the right payments
- [x] 3. A voided payment is crossed out with who and why, and is left out of every paid amount
- [x] 4. A collector cannot see, search or count payments from another member's people
- [x] 5. A Secretary or Member has no menu item and gets "not found", and no payment is in the page source
- [x] 6. Payments of another event never appear

Together with pledges:
- [x] 7. Each payment shows where the person's pledge stands now and links to them, also with no pledge or extra paid
- [x] 8. The contributors list shows what each person paid, equal to their own page, and the dashboard's "Received" equals the total

Recording:
- [x] 9. A Treasurer records a payment from the Payments page and from the contributors list, and every screen shows it
- [x] 10. A collector cannot search people to record for, record or void, also not by calling the actions directly
- [x] 11. The same form sent twice records one payment

Everywhere:
- [x] 12. Every new or changed screen fits at phone width (375px)

## Slices

### Slice 1: The payments page

- **Result:** all payments in one searchable list, each beside its pledge, with "Void" for those who may.
- **Touches:** a paged query in `lib/payments.ts`, a new page, the menu, refreshing after changes, the dashboard link.
- **Checks:** 1 to 7, the void part of 10, and 12.
- **Status:** done (2026-12-27)

### Slice 2: Paid amounts and recording from both lists

- **Result:** the contributors list shows what was paid, and money can be recorded from either list.
- **Touches:** the contributors list and its menu, the payment form, a person picker with its own checked search.
- **Checks:** 8 to 11, and 12.
- **Status:** done (2026-12-27)

## Build notes

Filled in while building: surprises, and changes from the plan.

Slice 1:
- Check 10 passed for voiding and check 12 for this slice. Both stay open because slice 2 adds to them.
- The query is in `lib/payment-list.ts`, not `lib/payments.ts`, because it needs the contributors search, which already uses `lib/payments.ts`.
- How a payment looks is shared with the person's page, in `components/payments/payment-parts.tsx`.
- "Collected by" has its own column only on wide screens. On smaller ones it sits under the name.
- Until slice 2, an empty page sends those who record money to Contributors.

Slice 2:
- The person is chosen in the dialog's first step, from a search with tappable results, not in a combobox. It leaves room on a phone for the phone number and balance.
- The search shows 8 people and says how many more match. While an answer is on its way it says "Searching…", never that nobody matches.
- One dialog saves at most one payment, also when the person is changed in between.
- On the contributors list, "Collected by" moved under the name below 1280px, to make room for "Paid".

Closing review:
- All 12 checks were verified again: tests, the pages of seven people with different access, and the browser at 375px.
- "Void this payment?" now names the person. On the Payments page two payments can have the same amount and day.
