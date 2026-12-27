# 003: Payments and balances

- **Status:** done (2026-12-27)
- **Phase:** 3
- **Created:** 2026-12-27

Status moves `draft` → `approved` → `in progress` → `done`. Only the owner approves.

## Problem

The committee can see what each person promised, but not what has arrived. The treasurer has to track received money somewhere else, and nobody can tell from myknot who still owes or how much the event really has.

Afterwards, the treasurer records each payment as it comes in, and everyone who can see contributions sees what was received and what is still expected.

## What exists today

Verified in the code and the development database:

- `Contributor` in `prisma/schema.prisma` has one `pledgeAmount`. There is no payment table, and nothing shows money received.
- `app/actions/contributors.ts` deletes a contributor permanently, with no check for payments. `deleteContributor` returns nothing, so the screen has no way to show a refusal.
- `app/e/[slug]/contributors/page.tsx` lists contributors with the total pledged. There is no page for one contributor. On a phone, the name, pledge and menu already fill the width.
- `lib/dashboard.ts` returns the contributor count and total pledged.
- `lib/money.ts` reads and shows whole shillings. It accepts `0`, which is right for a pledge but not for a payment.
- `contributions.view` and `contributions.record` are enforced for contributors. All 3 events in the development database have them on the default roles:

| Role | See payments | Record payments |
|---|---|---|
| Owner (any role) | yes | yes |
| Chairperson | yes | yes |
| Treasurer | yes | yes |
| Committee | yes | no |
| Secretary | **no** | no |
| Member | **no** | no |

Using these permissions as they are needs no data migration. The new table is an addition, so existing contributors and pledges don't change.

Assumed, not confirmed:

- myknot only records payments. It does not collect or send money (`docs/product.md`, also marked as assumed).
- Money arrives as cash, mobile money or bank transfer.

## Decisions needed

| # | Question | Recommendation | Why | Answer |
|---|---|---|---|---|
| 1 | How is a wrong payment corrected? | Void it and record it again. No editing or deleting. A voided payment stays visible, crossed out, with who voided it and why, and counts for nothing | People must be able to trust the money record. Editing would let an amount change without a trace | As recommended |
| 2 | Who can void a payment? | Anyone who can record one (`contributions.record`) | The treasurer can fix their own mistakes, and the name is kept. Limiting it to the owner or Chairperson needs a new permission and a change to existing events | As recommended |
| 3 | Can someone pay more than they pledged, or without a pledge? | Yes. They owe nothing, and the extra is shown | It happens, and refusing it would make the record wrong. The pledge stays as promised | As recommended |
| 4 | What is recorded with a payment? | Amount, date received, method (cash, mobile money or bank) and an optional reference such as the M-Pesa code | Enough to check against a phone or bank statement | As recommended |
| 5 | Can a contributor with payments be deleted? | No, even if every payment was voided | Deleting them would erase the money history. Their name, phone and pledge can still be edited | As recommended |

## Proposed change

Follows the answers above.

- **Data:** a new `Payment` table.
  - `id`, `eventId`, `contributorId`, `amount` (whole shillings, at least 1), `receivedOn` (a date without a time), `method`, `reference` (optional), `recordedById`, `createdAt`.
  - `voidedAt`, `voidedById` and `voidReason`, empty until it is voided.
  - `submissionId`, unique per event, so one form can only be saved once.
  - Deleting the event deletes its payments. Deleting a contributor who has payments is refused by the database (`Restrict`). Tried on temporary tables: it blocks the contributor and still allows deleting the event.
- **Balances:** always calculated from payments that are not voided, never stored.
  - One person: pledge minus paid. Below zero shows as "TZS X extra" with nothing owed.
  - The event: "Still expected" adds up what each person owes. It is not total pledged minus total received, because one person's extra would hide another person's debt.
- **Permissions:** `contributions.view` to see payments; `contributions.record` to record or void. No new keys.
- **Screens:**
  - New page for one contributor, opened from their name in the list: pledge, paid, balance, the payments, and "Record payment". A page rather than a dialog, because the payment list needs room on a phone.
  - Empty state: "No payments yet".
  - Contributors list: total received and still expected, and each person's balance. On phones the balance sits under the pledge.
  - Dashboard: received and still expected.
  - Without view access, or for a contributor from another event: the same "not found" page.

## Risks

- **The same payment recorded twice.** A double tap or a retry on a slow connection would count the money twice. `submissionId` makes the second save harmless. It can't catch two people each recording the same payment; the visible list and reference help them notice.
- **Wrong totals.** One forgotten filter would count voided payments. Keep the calculation in one file and test it with voided, extra and no-pledge cases.
- **Another event's data.** Check that the contributor belongs to the event before saving, and filter every void by `eventId` as well as `id`.
- **Deleting a contributor while a payment is being saved.** The database rule decides, not an earlier check, and the screen explains the refusal.
- **Voiding twice at once.** Only the first may succeed, so the first name and reason are kept.
- **Wrong day.** The server may run on UTC, three hours behind Tanzania. "Today" and the "not in the future" check must use Tanzanian time.
- **Losing the recorder's name.** If a user is deleted, the payment stays without a name, as contributors do today. Nothing deletes users yet.

## Out of scope

Collecting money, matching M-Pesa messages, receipts, reminders, refunds, importing or exporting, spending (the Budget phase), and a full history of pledge changes.

## Acceptance checks

- [x] 1. A Treasurer records a payment and sees it on the contributor's page, with the right paid amount and balance
- [x] 2. A zero, negative, decimal or non-number amount, a future date, or an unknown method shows an error and keeps what was typed
- [x] 3. Sending the same form twice records one payment
- [x] 4. A contributor with a payment cannot be deleted, and the screen says why. One without payments still can
- [x] 5. A Committee member sees payments but no record or void buttons, and cannot do either by calling the action directly
- [x] 6. A Secretary or Member sees no payment data and gets "not found" on the contributor's page
- [x] 7. Nobody can see, record or void a payment through another event
- [x] 8. A Treasurer voids a payment with a reason. It stays visible, crossed out, with who and why, and the balance goes back up
- [x] 9. A payment cannot be voided twice or without a reason
- [x] 10. Paying more than pledged shows the extra, and does not lower what others still owe in the event total
- [x] 11. The list and dashboard show the right received and still expected amounts, leaving out voided payments
- [x] 12. Every new or changed screen fits at phone width (375px)

## Slices

### Slice 1: Record a payment

- **Result:** a Treasurer opens a contributor, records a payment and sees the balance. Contributors with payments are protected.
- **Touches:** schema and migration, `lib/payments.ts`, `lib/money.ts`, `app/actions/payments.ts`, `deleteContributor` and its dialog, a new contributor page, a payment form
- **Checks:** 1 to 7 except voiding, and 12
- **Status:** done (2026-12-27)

### Slice 2: Void a payment

- **Result:** mistakes can be corrected without hiding them.
- **Touches:** `app/actions/payments.ts`, the payment list, a void dialog
- **Checks:** 8, 9, the voiding parts of 5 and 7, and 12
- **Status:** done (2026-12-27)

### Slice 3: Totals

- **Result:** the list and dashboard show what was received and what is still expected.
- **Touches:** `lib/contributors.ts`, `lib/dashboard.ts`, the contributors page, the dashboard
- **Checks:** 10, 11, 12, and 6 again for the new figures
- **Status:** done (2026-12-27)

## Build notes

Slice 1:

- Checks 5, 7 and 12 passed for everything built so far. They stay open because slices 2 and 3 add to them.
- `requireRecorder` and `requireId` moved to `lib/action-context.ts`, so both action files share them. Exporting them from a "use server" file would have made them public endpoints.
- If a form that was already saved is sent again with something changed, it shows what was recorded instead of "saved". Otherwise a corrected amount could be lost without anyone noticing.
- The database also refuses amounts below 1. Prisma can't express that rule, so it was added to the migration by hand.
- The void columns are already in the table, and the paid amount already leaves voided payments out. Nothing can set them until slice 2.
- Days before 2000 are refused, to catch a half-typed year.
- `lib/money.ts` needed no change. The action refuses zero.
- The invite dialog's Role list changes its default after an error in the same way that made Base UI log a warning in the payment form. Harmless, not changed here.

Slice 2:

- Checks 5 and 7 are complete now that voiding exists. Check 12 passed for this slice and stays open for slice 3.
- Voiding is final. There is no undo: record the payment again if it was voided by mistake.
- A reason is 3 to 200 characters, and everyone who can see contributions can read it.
- If someone else voided the payment first, the dialog stays open and says so, while the list behind it refreshes.
- If a form is sent again after its payment was voided, it no longer reports "saved", because nothing counts.
- The day a payment was voided is stored but not shown.

Slice 3:

- The contributors page and the dashboard take their totals from the same function, `listContributors`, so they can't disagree. It loads every contributor and payment in the event, which is fine for hundreds of people.
- Check 6 was checked again: Secretaries and Members get none of the new figures, in the page or its source.
- Recording or voiding a payment now refreshes the list and the dashboard as well as the contributor's page.
- The dashboard keeps members and roles in one row and the money figures in another.

Closing review (2026-12-27):

- All 12 checks were verified again: types, lint, 173 tests, the production build and the migrations from a fresh clone, and every screen in the browser at phone width.
- Every payment and contributor query is limited to the event, and every action checks session, membership and permission. No code changed.
- In development, the "not found" page can show a "negative time stamp" error for `ContributorDetails`. It comes from Next.js's own timing code. The page works and shows no data.
