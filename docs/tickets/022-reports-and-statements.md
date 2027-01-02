# 022: Reports, downloads and statements

- **Status:** done (no owner review)
- **Phase:** Refinement: R32, R33, R34
- **Created:** 2027-01-02

## Problem

The lists show ten people at a time. The committee can't hand over a list of who owes, close the books after the wedding, or show someone what they gave.

## What exists today

Totals on the dashboard, lists of contributors and payments with filters, and a page for each person.

## Decisions needed

| # | Question | Recommendation | Why | Answer |
|---|---|---|---|---|
| 1 | Who sees reports? | `see_reports`, in no default role. Each report also needs the sight of what is in it, and holds only the people that member may see | A report tells nothing that the lists wouldn't | As recommended (chosen by Claude) |
| 2 | Who downloads? | `download_reports`, apart from seeing, in no default role. Every download is kept in the history | A file with everyone's phone number leaves myknot for good | As recommended (chosen by Claude) |
| 3 | How is a PDF made? | The page prints well, and every browser and phone saves that as PDF | Nothing to install, and letters of any language work | As recommended (chosen by Claude) |
| 4 | In which language is a statement? | That person's, otherwise the event's | They read it, not the committee | As recommended (chosen by Claude) |
| 5 | Does a statement tell why a pledge changed or a payment was voided? | No | Reasons are notes among the committee | As recommended (chosen by Claude) |
| 6 | Can reports be made after the event is archived? | Yes, and downloaded | That is when the books are closed | As recommended (chosen by Claude) |

## Proposed change

- **Data:** none.
- **Permissions:** `see_reports`, `download_reports`.
- **Screens:** Reports in the menu, with summary, contributors, pledges, payments and who still owes. A statement from each person's page.

## Risks

A name typed as a formula would run when a CSV is opened in Excel, so such text gets a quote before it.

## Out of scope

Reports by e-mail on a schedule. Method and reference of a payment, which aren't kept.

## Acceptance checks

- [x] Totals of every report agree with the dashboard, and voided payments count for nothing
- [x] Filters by date, group and status narrow a report, and the download has the same rows
- [x] Nobody gets a person, phone or amount in a report that they may not see elsewhere
- [x] Excel opens the .xlsx with real numbers and dates, and a CSV can't run formulas
- [x] Downloads need their own permission and are in the history
- [x] A statement shows pledge, payments, changes and balance, in the person's language, and prints without menus

## Build notes

- `lib/reports.ts` makes each report as a plain table, which the page, the Excel file and the CSV share, so they can't differ.
- The Excel file is written here with `fflate`. The library that goes with the reader brings a dozen packages for it.
- File formats: an `.xlsx` with one sheet, or a UTF-8 CSV with commas. Title, filters, single figures, an empty row, then column titles, rows and totals. Times are in Tanzania's.
- Files are made at once, not in the background: hundreds of rows take well under a second.
- The printed look was checked by turning the print rules on in the browser, not on paper. The Excel file was read back by a test, not opened in Excel.
