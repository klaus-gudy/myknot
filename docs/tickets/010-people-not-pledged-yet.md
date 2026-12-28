# 010: People who haven't pledged yet get their own page

- **Status:** done (approved and built 2026-12-29)
- **Phase:** 4g
- **Created:** 2026-12-28

Status moves `draft` → `approved` → `in progress` → `done`. Only the owner approves.

## Problem

Someone imported from a contact list becomes a contributor at once, although they have promised nothing. The Contributors page mixes them with people who really support the event, its count is too high, and collectors can't see who they still need to ask.

Afterwards people who haven't pledged have a page of their own, where they are also imported. When they pledge or pay, they are on Contributors instead, without anyone moving them.

The owner already decided on 2026-12-28:

- It is a separate item in the menu, not a second view on Contributors.
- A contributor is someone who has pledged or has a payment.
- Importing belongs to the new page.
- The phone number connects a person to their pledge.

## What exists today

Checked in the code and the development database on 2026-12-28:

- Everyone is a `Contributor` row. `pledgeAmount` is 0 when nothing was promised. In the demo event 36 of 423 people have no pledge, and 13 of those have paid. So 23 would move to the new page.
- A phone can appear once per event, enforced by the database. When someone pledges through a link and their phone is already there, `submitPledge` changes that person's pledge. Name and collector stay. So the connection the owner describes works already.
- `listContributors` (dashboard) and `pageOfContributors` (the page, and the search when recording a payment) read everyone in scope. Pledged, paid and outstanding totals don't change by leaving out people with neither. The people counts do, also in "Collections by member".
- "Add" on Contributors offers one person, contacts, and a list (`add-contributors-menu.tsx`). A pledge is optional in the form.
- An import skips anyone already in the event and never changes them.
- Someone without a phone can't be matched. If they pledge through a link, they become a second person. The demo has 2 people with neither phone nor pledge.
- Someone whose only payment was voided still has that payment, so they can't be deleted.

Assumed, not confirmed:

- "Move" means where a person is shown. Their history, collector and page stay the same.

## Decisions needed

| # | Question | Recommendation | Why | Answer |
|---|---|---|---|---|
| 1 | What is the menu item called? | "Not pledged yet" | It says exactly who is there. "Leads" sounds like selling | Another name; none was given. "Leads", the word the owner used first |
| 2 | How are the two kept apart in the database? | One record per person. The pages differ by one rule: a pledge, or a payment that isn't voided, makes someone a contributor | People move by themselves, in both directions, and one phone can never be in both. Two tables would need every person copied across, and access, import and phone checks built twice. On screen there is no difference | As recommended |
| 3 | An imported list may hold pledges. Where do those people go? | Straight to Contributors. The preview says how many go to each page | They have pledged. Holding them back would make someone type it again | As recommended |
| 4 | The list has a pledge for someone who is on "Not pledged yet". What then? | Their pledge is filled in, and they move. Anyone who already has a pledge stays unchanged | Common: contacts first, a spreadsheet with amounts later. Today they are skipped. Only an empty pledge is filled, so nothing is overwritten | As recommended |
| 5 | Must someone without a pledge have a phone? | Yes, when added or imported from now on | Without it nothing connects them to their pledge, and they would be counted twice. Those already there stay | As recommended |
| 6 | Does "Add contributor" need a pledge? | Yes. Without one, people are added on the new page. Someone who only gives money is added there first, and "Record payment" moves them | Otherwise a new person would vanish from the page they were just added on | As recommended |

## Proposed change

- **Data:** no change to the tables. One new rule in `lib/contributor-access.ts`, beside the scopes, says who is a contributor. Every list and count uses it.
- **Permissions:** none new. The new page follows Contributors:

| Role | Sees | May add, import and change |
|---|---|---|
| Owner, Chairperson, Treasurer | everyone | everyone |
| Committee | their own people | their own people |
| Secretary, Member | nothing, not in the menu | nothing |

  Someone given "Collect contributions" or "See all contributions" as an extra has the same access as on Contributors. Existing events work the same, because no role changes.
- **The new page:**
  - A table with name, phone and "Collected by", with search, sorting by name, and the "Collected by" filter for those who see everyone. On phones the collector is hidden, as on Contributors.
  - Buttons: "My link", because this is where people are asked, and "Add" with one person, contacts and a list.
  - Row menu: "Add pledge", "Record payment" for those who may, "Edit", "Move" and "Delete".
  - Empty: "Everyone here has pledged", or if the event has nobody yet, how to add people.
- **Contributors:** only those who pledged or paid. "Add contributor" is one button again, with a pledge required. "My link" stays.
- **Removing a pledge** from someone who hasn't paid, or voiding their only payment, puts them back on "Not pledged yet". The edit form says so before saving.
- **A person's own page** stays one page with one address. Its back link goes to the list they are on.
- **Recording a payment** still finds everyone, on both pages.
- **Dashboard:** counts contributors only. The step "Add contributors" is done when there is someone on either page, and leads to the new page.

## Risks

- **A list that forgets the rule** would show or count the wrong people. The rule is in one place, and a test checks that every person is on exactly one of the two pages and that the totals stay the same.
- **People seem to disappear** when they move. After adding a pledge or a payment, a short message says they are now on Contributors.
- **The pledge link must not tell strangers who is in the event.** Its answer stays the same for everyone.
- **Filling in pledges from a list** changes people who exist. It only fills an empty pledge, only for people the importer may change, and the preview shows it first.
- **The menu gets a sixth item** for most members. It has to fit on a phone.
- Ticket [009](009-import-from-contacts.md) still waits for a try on real phones. Contacts keep working the same way; only the button moves.

## Out of scope

- Marking people as asked, or as having said no.
- Reminders, or sending the link to many people at once.
- Choosing several people and changing them together.
- "40 of 120 have pledged" on the dashboard.

## Acceptance checks

- [x] Every person of the event is on exactly one of the two pages, also after a pledge, payment, void or edit
- [x] Someone imported without a pledge is on "Not pledged yet" and not on Contributors
- [x] When they pledge through a link with the same phone, they are on Contributors with the same collector and name, and no longer on the first page
- [x] Recording a payment for someone without a pledge moves them. Voiding it moves them back
- [x] Removing the pledge of someone who hasn't paid moves them back, after saying so
- [x] A list with and without pledges puts each person on the right page, as the preview said
- [x] A list fills in the pledge of someone who had none, and changes nobody who had one
- [x] A new person without pledge and phone is refused, in the form and in a list, with a reason
- [x] Pledged, collected and outstanding on the dashboard are the same as before the change
- [x] A Committee member sees only their own people on the new page, and can't open or change another member's
- [x] A Secretary or Member has no menu item, gets "not found" at the address, and can't import by calling the action directly
- [x] Both pages and the menu fit a phone of 375px

## Slices

Each slice can be used or tested on its own. The owner asked for both together, on 2026-12-29. Where this ticket says "Not pledged yet", the page is called "Leads".

### Slice 1: Two pages

- **Result:** "Not pledged yet" is in the menu, each person is on the right page, and they move when they pledge or pay.
- **Touches:** the rule in `lib/contributor-access.ts`, `lib/contributors.ts`, dashboard counts, the menu, the new page, Contributors, a person's back link, tests. The "Add" menu moves to the new page.
- **Checks:** all about who is where, access and totals.
- **Status:** done

### Slice 2: Adding and importing with the new rules

- **Result:** a phone is required without a pledge, "Add contributor" requires a pledge, and a list puts people on the right page and fills in missing pledges.
- **Touches:** `lib/contributor-input.ts`, `lib/contributor-import.ts`, both import actions, the preview, the forms, tests.
- **Checks:** all about forms and lists.
- **Status:** done

## Build notes

- The two pages share their search, filter and order in `lib/people-page.ts`.
- `changeContributions` in `lib/pledge-completion.ts` now wraps every change to one person's pledge or payments, and says if it moved them. A message says so on screen.
- The preview first counted people with a pledge as leads, because it read an amount that was already written out as text. Found in the browser. The server now says which page each person goes to.
- Someone without a pledge whose only payment is voided can be a lead without a phone. They stay, as those already there do.
- A lead's own page is at `/contributors/<id>` like everyone's, so the bar at the top says "Contributors". The link back says "Leads".
- No access for a Secretary or Member was checked by tests, not in the browser. Choosing from contacts was only moved, and still waits for a real phone (ticket 009).
