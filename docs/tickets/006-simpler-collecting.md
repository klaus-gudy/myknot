# 006: Simpler collecting, after trying it with a lot of data

- **Status:** done (2026-12-28)
- **Phase:** 4c
- **Created:** 2026-12-28

Status moves `draft` → `approved` → `in progress` → `done`. Only the owner approves.

## Problem

The owner tried the app with 420 contributors and found it asks for too much and shows some things in the wrong place:

1. Every pledge sent through a link waits for someone to accept it. With many, they push the contributors out of sight.
2. Recording a payment asks for a date, a method and a reference. Only the amount matters.
3. The payments list doesn't begin with what they look for: who, their phone, what they pledged, what arrived.
4. Whether someone owes or has paid in full is grey text, hard to scan.
5. Pages take long to open.
6. On Committee, pending invites sit in a second card under the members.
7. "By member" on Contributors is a report. There is nothing to do there.

Afterwards, a pledge counts at once, a payment is one number, and each screen shows only what belongs there.

## What exists today

Checked in the code, in the development database and by measuring, on 2026-12-28:

- `submitPledge` saves a `PledgeRequest`, which counts for nothing until `acceptPledge` makes it a contributor. At most 60 an hour through one link. A phone can be in an event once.
- `Payment` has `receivedOn` (a day), `method` (required) and `reference`, besides `createdAt`, the exact time it was recorded.
- Only the demo event has payments. The owner's other events have none, so dropping columns loses no real data.
- The members report is `contributionsByMember` in `lib/collectors.ts`, shown only to those who see everyone.
- `next.config.ts` has `cacheComponents` on, but nothing is cached yet: every page asks the database each time.

**Where the time goes.** The same pages, as the Treasurer of the demo event, after the first load:

| Page | Development server (`npm run dev`) | Real build (`npm run start`) |
|---|---|---|
| Dashboard | 0.1 to 0.3 s, once 11 s | 0.04 to 0.12 s |
| Contributors | 0.3 to 0.6 s | 0.03 s |
| By member | 0.1 to 0.3 s | 0.02 to 0.06 s |
| Payments | 0.1 s | 0.02 s |
| Committee | 0.1 s | 0.02 s |

First loads took up to 19 s in development and 0.4 s in the real build. So most of the waiting is the development server preparing pages, which no caching of data removes. Caching helps in another way: online, the database will be further away than it is on this computer.

Assumed, not confirmed:

- "Method and reference and date ignore them" means the form asks only for the amount.
- "Guests" in the owner's messages are contributors.

## Decisions needed

| # | Question | Recommendation | Why | Answer |
|---|---|---|---|---|
| 1 | What happens to a pledge sent through a link? | It becomes a contributor of that link's member at once, and counts | What was asked. It reverses the decision of 2026-12-27 | As recommended |
| 2 | What if that phone is already on the list? | Their pledge becomes the new amount. Their name and their member stay. The person's page lists every pledge sent, with its time | People correct themselves, and the last word is usually right. The history shows if a stranger did it, and it can be put back | As recommended |
| 3 | What happens to pledges waiting now? | They are accepted, oldest first, by the same rules | Otherwise they would disappear | As recommended |
| 4 | What happens to the date, method and reference of a payment? | Removed from the form, the lists and the database. The time recorded is the only time | Keeping hidden fields means maintaining them for nobody. No real payment has them | As recommended |
| 5 | Which statuses do contributors have? | "Owed", "Fully paid", and "No pledge" for those who promised and paid nothing | Two don't cover everyone: 10% of the demo has no pledge. Paying extra, or without a pledge, is "Fully paid" | As recommended |
| 6 | Where does "By member" go? | To the dashboard, as "Collections by member", with how much of the pledges has arrived. The tab goes | It answers "how are we doing?", like the totals beside it. A reports page for one table is too much; look again when Budget exists | As recommended |
| 7 | How is it made faster? | Three things: a command that runs the real build, contribution data cached per event and refreshed by every change, and pages already seen shown again at once for 30 seconds | The first is what will be noticed now, the others once it is online | As recommended |

## Proposed change

- **Data:** one migration for pledges and one for payments.
  - `PledgeRequest` becomes a history: it points to the contributor, and loses its status and who decided.
  - `Payment` loses `receivedOn`, `method` and `reference`, and gets an index for listing an event's payments by time.
- **Permissions:** no new ones, and nobody sees more than today. The same for existing events.

| Role | Contributors | Payments | Collections by member |
|---|---|---|---|
| Owner, Chairperson, Treasurer | Everyone | All, and can record | yes |
| Committee | Their own people | Their own people's | no |
| Anyone given "See everyone's contributions" | Everyone | All | yes |
| Secretary, Member | No page | No page | no |

- **Pledging through a link:** the same form. Afterwards: "Thank you! Your pledge was received." The answer stays the same whether or not the phone was known.
- **Contributors:** no "Waiting pledges" card. Tabs "My people" and "Everyone". Columns: Name, Phone, Collected by, Pledged, Paid, Balance, Status. On a phone the badge sits under the name.
- **A contributor's page:** "Pledges sent through a link", with amount and time, if there are any.
- **Recording a payment:** who it came from, where they stand, and the amount. Nothing else.
- **Payments:** Name, Phone, Pledged, Received, Recorded by (with the time), and "Void". Latest first. Voided ones stay crossed out with the reason. Search by name or phone.
- **Committee:** tabs "Members", "Roles" and "Invitations". The last, with how many are waiting, only for those who may invite. Empty: "No invites waiting".
- **Dashboard:** under the totals, for those who see everyone: each member with people, pledged, received, still expected and a bar for the share received. A name opens that member's people. Those not assigned come last.
- **Speed:**
  - `npm run preview` builds the app and runs it at http://localhost:4200, beside the development server.
  - Lists and totals are cached per event, with a label. Every change to that event's contributions, members or roles clears the label, so the next page is right.
  - Who someone is and what they may see is never cached.

## Risks

| Risk | Prevention |
|---|---|
| **Anyone with a link can put false pledges in the totals, or change the pledge of someone whose phone they know.** The biggest risk, and the price of having no acceptance | At most 60 an hour per link, the trap for bots stays, a link can be turned off. Every pledge sent is on the person's page. "Received" can't be touched, because only members record payments |
| The form tells a stranger who is contributing | It answers the same for a known and an unknown phone; a test compares them |
| The cache shows someone else's data, or data of another event | The event and whose people may be seen are part of what is cached. Access is checked before, every time. Tests and the pages of seven people |
| The cache shows old figures | One function clears it, called by every action that changes them; a test covers each. It also expires after a minute |
| Someone else's change shows late | At most 30 seconds, only on a page seen just before. Your own changes show at once |
| Two pledges for one phone arrive at the same moment | The database allows a phone once per event; the second becomes a change |
| Money received on Saturday and recorded on Monday shows Monday | Accepted by asking for no date |
| An M-Pesa code can no longer be looked up | Accepted. The field can come back if the treasurer misses it |

## Out of scope

- Filtering contributors by status, and sorting by column. Worth a look after the badges have been used.
- A reports page, exports and charts over time.
- Telling members when someone pledges.
- Checking phone numbers with a code. Phase 7.

## Acceptance checks

Pledges:
- [x] 1. A pledge through a link shows at once under that member, and counts in every total. There is nothing to accept or decline
- [x] 2. A phone already on the list gets the new amount and keeps its name and member. The person's page lists what was sent and when
- [x] 3. The form answers the same for a known and an unknown phone. The same form sent twice adds one person
- [x] 4. Pledges that were waiting are contributors after the migration, and no contributor is lost or doubled

Payments:
- [x] 5. Recording asks only for the amount. The time is saved by itself, and the same form sent twice saves one payment
- [x] 6. The list shows name, phone, pledged, received, and who recorded it when, latest first. Voided ones are crossed out and don't count
- [x] 7. Totals before and after the migration are equal

Screens:
- [x] 8. Every contributor has the right badge in its own column: owed, fully paid, or no pledge
- [x] 9. Invitations have their own tab, which someone who cannot invite does not see
- [x] 10. The dashboard shows collections by member, adding up to its own totals. A collector, Secretary or Member cannot see it, nor find it in the page source

Speed:
- [x] 11. Opening a list or the dashboard again asks the database nothing about contributions, and any change shows on the next page
- [x] 12. A collector cannot get another member's people, or another event, from the cache
- [x] 13. Someone who loses a permission loses the page on the next request, not when a cache expires
- [x] 14. `npm run preview` runs the real build, and every page opens within 0.2 s after the first time

Everywhere:
- [x] 15. Collectors, Secretaries and Members see and do no more than before
- [x] 16. Every changed screen fits at phone width (375px)

## Slices

### Slice 1: Pledges count at once

- **Result:** a pledge through a link is a contributor right away, with its history.
- **Touches:** a migration, `submitPledge`, removing accept and decline, the contributors page, a contributor's page, the demo data.
- **Checks:** 1 to 4.
- **Status:** done (2026-12-28)

### Slice 2: A payment is one number

- **Result:** recording asks for the amount only, and the list begins with who paid.
- **Touches:** a migration, the payment form, the payments list, a contributor's page, the demo data.
- **Checks:** 5 to 7.
- **Status:** done (2026-12-28)

### Slice 3: Status badges and the invitations tab

- **Result:** who owes is seen at a glance, and invites have their place.
- **Touches:** the contributors list, the committee page.
- **Checks:** 8 and 9.
- **Status:** done (2026-12-28)

### Slice 4: Collections by member on the dashboard

- **Result:** the dashboard shows how collecting goes for each member.
- **Touches:** the dashboard, the tabs of the contributors page.
- **Checks:** 10.
- **Status:** done (2026-12-28)

### Slice 5: Speed

- **Result:** pages open quickly, and still show every change.
- **Touches:** `lib/contributors.ts`, `lib/payment-list.ts`, `lib/dashboard.ts`, what every action clears, `next.config.ts`, `package.json`.
- **Checks:** 11 to 14.
- **Status:** done (2026-12-28)

15 and 16 are checked in every slice.

## Building without the owner

The owner will be asleep. Once this ticket is approved, all five slices are built one after another, without stopping between them and without questions:

- Each slice is checked and committed before the next one starts, so each can be undone by itself.
- Before each migration, a copy of the development database is saved outside the repository, so nothing is lost if one goes wrong.
- Smaller surprises are decided the simplest and safest way, and written in the build notes.
- If something would give anyone more access, or lose data that this ticket doesn't name, that slice stops where it is and the others that don't need it go on.
- Nothing is pushed. In the morning there is one report: what was built, how it was checked, what was decided on the way and what is left.

## Build notes

Filled in while building: surprises, and changes from the plan.

Slice 1:
- The migration was tried on a copy first, with a phone waiting twice and a declined pledge. All 421 contributors kept their name, member and pledge; the waiting ones were added once each.
- The history shows the name typed on the form too. If it isn't theirs, someone else sent it.
- Pledges declined before stay in the database without a contributor, and show nowhere.
- The demo event was made again for the new shape. A pledge the owner had sent to it was sent again.

Slice 2:
- Before and after the migration: 356 payments counting for TZS 35,552,000 and 11 voided, the same ids, amounts and times.
- "Collected by" left the payments list, to keep it to what was asked for. It is on the person's page.
- The demo payments kept the time they were recorded, so the order changed a little where that differed from the day received.
- A payment recorded late shows when it was recorded, not when the money arrived. That is the choice made in decision 4.

Slice 3:
- On a phone the badge sits under the name. There is no room there for a column.
- The Balance column shows a dash for someone who paid exactly; the badge says the rest.
- Someone who may not invite has neither the tab nor the invited numbers in the page source.

Slice 4:
- The share is of the pledges, rounded down, and leaves out money paid beyond a pledge. So 100% always means nobody owes anything.
- The table and the totals above it come from one list.
- Someone who sees everyone but collects from nobody had only one tab left, so for them the tab bar is gone.
- An old address of the "By member" tab opens the first tab.

Slice 5:
- In the real build, opening a page again asks the database nothing about contributions. The server answers in 14 to 55 ms.
- A page seen in the last 30 seconds comes back in 9 to 21 ms, without asking the server.
- At first, opened from the menu the first time, or after 30 seconds, a page takes about 320 ms. Its data arrives after 32 ms, but React keeps a loading outline on screen for at least 300 ms so that it doesn't flicker. The owner asked for it to be faster.
- Now the page before stays until the next is ready, and the outline shows only if that takes over 200 ms. Opening takes 17 to 83 ms, also after 30 seconds and at phone width. With the database stopped, the outline came after 216 ms and then the page.
- Member and role changes clear nothing, because nothing about members or roles is cached.
- The seconds-long waits seen before were the development server compiling. That still happens on port 4100.
- In a browser tab that isn't on screen, pages of the real build don't become interactive until they are shown. Tests in a hidden browser must bring it forward first.
