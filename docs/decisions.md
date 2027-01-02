# Decisions

Newest first. Add an entry when a choice would be expensive to reverse, or when someone would reasonably ask "why not the other way?". Don't rewrite old entries; add a new one that replaces them.

Entries dated before 2026-12-26 were reconstructed from code comments and commits.

## 2027-01-02: Login uses a password, and a code only to prove a phone

From ticket [024](tickets/024-safe-login.md). Chosen by Claude, not yet reviewed by the owner:

- Signing up and replacing a password take a code by SMS. Logging in doesn't, because each code costs money and needs a working network. An invite to the number counts as proof.
- Attempts are counted in Postgres, so no other service is needed.
- Without a working SMS account, a real server lets new people in by invite only.

## 2027-01-02: Email goes through any mail account, after SMS

From ticket [023](tickets/023-email.md). Chosen by Claude, not yet reviewed by the owner:

- SMTP, so any mail service works and can be replaced.
- Automatic messages go by SMS, and by email only to people who can't get one. Nobody is written to twice about one payment.
- Events may send none until whoever runs myknot allows a number, as with SMS.

## 2027-01-02: Reports show only what someone may see anyway

From ticket [022](tickets/022-reports-and-statements.md). Chosen by Claude, not yet reviewed by the owner:

- Seeing and downloading are separate permissions, and no role starts with either. Each download is kept in the history.
- A PDF is made by printing the page, and the Excel file by a small writer of our own. Neither needs a library.

## 2027-01-02: One history, and notices are read from it

From tickets [017](tickets/017-history-and-removing-members.md) and [021](tickets/021-notices-and-attention.md). Chosen by Claude, not yet reviewed by the owner:

- Each change is kept once, with its reason. Notices show the same rows, as far as the member may see them.
- Phone numbers are not in it, because the history stays after a person is deleted.
- Seeing the whole history and removing members are permissions no role starts with.

## 2027-01-02: A wedding has a status, and only people change it

From ticket [018](tickets/018-wedding-status-and-details.md). Chosen by Claude, not yet reviewed by the owner:

- Collecting, Closed, Postponed, Cancelled or Archived. The last day to contribute closes nothing, because many pay later.
- Archived is read-only for everyone, the owner too, until it is opened again.

## 2027-01-02: A group's pledge is what its people pledged

From tickets [019](tickets/019-groups-filters-and-imports.md) and [020](tickets/020-family-pledges.md). Chosen by Claude, not yet reviewed by the owner:

- Someone is in one group at most, so totals by group add up. A family's pledge is split over its people, never stored as well, so it can't count twice.
- People can be made inactive instead of deleted. Their money stays counted.

## 2026-12-31: Guests are invited by SMS, or from the member's own WhatsApp

From ticket [016](tickets/016-invite-guests-to-pledge.md). The owner asked to invite one or several guests to pledge:

- WhatsApp opens on the member's phone with the text written, one chat after another. myknot never sends it itself.
- It is kept as a message like an SMS, so "not again within 7 days" and "3 times at most" count for both together. It means the chat was opened, not that anything was sent.
- It takes `share_pledge_link`, not `send_sms`: it is the member's own link, from their own phone, and costs nothing.
- Everyone, also the owner, invites only their own guests.
- Those who invite on WhatsApp can also mark their own guests "Don't message", without `send_sms`.

## 2026-12-30: No tasks

The owner dropped the Tasks phase after seeing what it would look like. myknot is about people and money. The `manage_tasks` permission is still stored in roles; nothing checks it and no screen offers it.

## 2026-12-30: The budget's totals are on the dashboard

Asked for by the owner. Totals belong on the dashboard, each kind with its own permission; a module's page shows its list. `see_budget_totals` shows what is planned, spent and still to pay, and `see_budget` shows the items. Neither brings the other. Money in hand also takes `see_all_totals`.

## 2026-12-30: The budget is money going out, and has its own permissions

From ticket [015](tickets/015-budget.md). The owner asked for its own permissions:

- The contribution goal stays with Wedding details. A budget has items with a planned amount, and spending recorded for them.
- Seeing, planning, recording and voiding are separate permissions. Chairperson and Treasurer start with all four, other roles with none.
- Seeing the budget doesn't show what the event collected. That still takes `see_all_totals`.
- Spending works like payments: it never changes, it is voided with a reason, and an item with any spending can't be deleted.

## 2026-12-30: Original message texts live in the code, changes in the database

From ticket [014](tickets/014-message-templates.md), after the owner's specification:

- The originals and the variables are code. An event stores only what it changed or added, as versions that are never overwritten. So no event can touch another's texts.
- What happened, whether to send, what to say and how to send are four separate parts.
- A template says who it is for, and that decides which variables it can use and what is checked just before sending.
- The exact text sent is kept with the message. This replaces "nor the text" in the entry below; the phone number is still not stored.
- Templates for things myknot can't do yet exist, and say so.

## 2026-12-30: SMS wait in a table, and a small program sends them

From ticket [013](tickets/013-messages-sent-by-myknot.md). The owner chose SMS before WhatsApp, and Notify Africa:

- No message broker. Postgres is the queue, and `npm run sms` runs beside the app. One event is about 900 SMS.
- An SMS that may have gone out is never repeated by itself. A missed reminder is better than two, and each costs money.
- Events may send none until whoever runs myknot allows a number, because they pay for all of them.
- Members send only to their own guests, with `send_sms`, which no role starts with. Follow-ups by themselves are off until the event turns them on.
- Neither the phone nor the text is stored with a message.

## 2026-12-29: People who haven't pledged are called guests

Asked for by the owner. "Leads" becomes "Guests" on screen, in the address, in the code and in the permission names (`see_own_leads` is now `see_own_guests`), so there is one word for one thing. A migration renames the stored permissions; nobody's access changes. Older entries, tickets and migrations keep the old word.

## 2026-12-29: The Treasurer sees everyone's people and payments

Asked for by the owner. Replaces "also Treasurer" in the entry below; every other role still starts with its own data:

- The Treasurer sees everyone's leads, contributors and payments, and records everyone's payments. Otherwise only the owner could record money that a Committee member's person paid.
- Editing, deleting, moving and voiding for others stay with the owner, and so do everyone's totals on the dashboard.
- Existing Treasurer roles that nobody changed got this too. Changed ones stay as they are.
- The price: only the owner can make someone Treasurer or take that away, because nobody can give what they lack. The Chairperson could before.

## 2026-12-29: Everyone starts with their own data only

From ticket [011](tickets/011-own-data-only.md). Asked for by the owner. This replaces the three levels for contributions from 2026-12-27, and the rule that the Treasurer sees everyone:

- Every role, also Chairperson and Treasurer, starts with its own people, their payments and their totals. Only the owner sees everything.
- Each module has its own permissions, one for each thing someone can do, and mostly two: for their own people and for everyone's.
- Nobody can give what they lack, so only the owner can hand out "everyone's" at first.
- Seeing the other members, and their phone numbers, are permissions. This answers a question that was open until now.
- Whoever adds a person is their collector.
- An import is kept as a record of who, when and how many, without names.

## 2026-12-29: Tickets are built without waiting for approval

Asked for by the owner. Replaces the rule that the owner approves each ticket before building:

- Claude takes the recommended answer to each open decision, marks it "(chosen by Claude)" in the ticket, and builds every slice without stopping.
- Between equal options it takes the one that gives less access, keeps more data and is easier to undo.
- The price: the owner sees product decisions after they are built. The final report lists them, those on data, access and scope first.

## 2026-12-29: People who haven't pledged are leads, on their own page

From ticket [010](tickets/010-people-not-pledged-yet.md). Asked for by the owner:

- A contributor has pledged, or has a payment that isn't voided. Everyone else is a lead. Counts of contributors leave leads out.
- Both are the same record in the database. The pledge and payments decide which page someone is on, so they move by themselves and one phone can't be on both. A separate table would need people copied across.
- Lists and contacts are imported on Leads. People whose pledge is in the list go straight to Contributors.
- Importing fills in a pledge for someone who had none. It never replaces one.
- A lead needs a phone number, because nothing else connects them to their pledge later. Those added before this rule stay.

## 2026-12-28: Contacts are chosen on Android, and come from a file on iPhone

From ticket [009](tickets/009-import-from-contacts.md):

- Websites can open the contact picker on Android only. iPhone users choose a contacts file instead. A real picker there would need a native app.
- We ask for names and numbers only, and save nothing before the preview is accepted.
- People from contacts have no pledge. It is filled in later, by hand or through a pledge link.
- If a contact has several numbers, the first valid one is used.

## 2026-12-28: The payment that completed a pledge is marked in the database

Asked for by the owner, so that Payments can show it in green without adding up everyone's payments each time:

- `Payment.completesPledge` is true for the one payment that took what someone had paid to their pledge. Payments after it are extra and are not marked.
- It can stop being true. Voiding a payment, editing a pledge, or a new pledge sent through a link marks that person's payments again, in the same transaction. The price: any new code that changes a payment or a pledge must do this too.
- Only the mark is stored. Paid amounts and balances are still calculated.

## 2026-12-28: One filter instead of tabs, and less on phones

After the owner used both pages on a phone. This replaces the "My people" and "Everyone" tabs from earlier entries:

- Contributors has one "Collected by" filter, with "My people" in it, for those who may see everyone. It opens on everyone. Other collectors see only their own people and no filter.
- Payments can be sorted, and narrowed to who recorded them.
- On small screens neither list says who collected or recorded something. A voided payment is only crossed out there; the person's own page says who voided it and why.
- Adding one person and importing a list are one button with two choices.

## 2026-12-28: Contributors show how far each pledge is paid

From a picture the owner sent. This replaces the part of the entry below about badges:

- The status is "Not paid", "Partial", "Paid" or "No pledge", over a bar of how much of the pledge is paid. Extra money doesn't make the bar longer.
- Amounts in the list have no "TZS". It is said once, above the list.

## 2026-12-28: Rows carry their own menu, and Contributors shows the balance only

After the owner used both pages:

- A role is opened, renamed and deleted from the three-dot menu in its row, like a contributor. Its own page no longer has those buttons.
- What someone still has to pay is a plain amount under "Balance", without the word "owed" or an "Owed" badge. "Fully paid" and "No pledge" keep their badges.
- "Everyone" can be narrowed to one member's people. The list offers those who may collect, and "Not assigned". Someone who lost that permission but still has people is reached from the dashboard.

## 2026-12-28: Why a payment was voided is one press away

After the owner used the Payments page. The rules for voiding stay as they were:

- A voided payment is crossed out with a "Voided" badge. Pressing the badge shows who voided it, when and why. The reason is no longer in the row, where it made the row taller.
- "Void payment" is in a three-dot menu, although it is the only thing there. The button is red because voiding can't be undone.

## 2026-12-28: Permissions are shown in plain words

After the owner used the tags on screen. This replaces the parts of the entry below about what is shown:

- The code and the database keep the tags, such as `handle_contribution`. The screen shows a name, such as "Handle contributions and money".
- A name has to be clear by itself. The explanations and "What do these mean?" are gone. The search also finds other words, such as "payments".
- On Committee, someone's extras are one badge, such as "+3 more". "Access" shows which they are.

## 2026-12-28: Permissions are tags

From ticket [008](tickets/008-permission-tags.md), after the owner tried the Roles page:

- A permission has one name, such as `invite_members`, on screen, in the code and in the database. This replaces the names with a dot and the titles in plain words. Entries and tickets from before keep the old names.
- What a tag means is explained beside the list, not in it, and the search also finds plain words.
- A role's permissions are chosen first and saved together, like one person's. This replaces saving at each click.
- One person's extras are shown on Committee only to those with `view_roles`, like what a role allows. Everyone who can change extras has it.

## 2026-12-28: A member can have several roles, and permissions are never kept in the login

From ticket [007](tickets/007-roles-and-permissions.md). Built on 2026-12-28:

- Permissions are read from the database on every request, not put in an access token. A change works on the next click, and access that is taken away is gone at once instead of at the next login.
- A member may do everything any of their roles allows, plus their extras. Everyone keeps at least one role. An invite carries one.
- Seeing roles needs its own permission, `roles.view`. By default only the owner and Chairperson have it.
- `members.manage` allows changing which roles a member has, but only roles whose permissions the giver holds, and never their own. Secretaries hold it, so they can give or remove Secretary and Member.
- The list of permissions stays in the code, because a permission does nothing until code checks it. Which role holds which is set on screen.

## 2026-12-28: Pledges count at once, and a payment is only an amount

From ticket [006](tickets/006-simpler-collecting.md), after the owner tried the app with 420 contributors:

- A pledge sent through a link counts at once. This replaces the 2026-12-27 rule that a member accepts it first. The price: false pledges are possible, and are corrected afterwards. Every pledge sent is kept on the person's page.
- If the phone is already on the list, the new amount replaces the pledge. The name and the member stay.
- A payment is an amount, who recorded it and when. There is no day received, method or reference.
- "By member" is a report, so it lives on the dashboard.
- Contribution data may be cached per event. Who someone is and what they may see is never cached.
- When a page is opened, the one before stays until the new one is ready. An outline shows only after 200 ms, because showing it at once made every page take 300 ms.

## 2026-12-27: Payments have their own page, beside the pledges they go towards

From ticket [005](tickets/005-payments-page.md). Built on 2026-12-27:

- Whoever sees a contributor sees their payments, on the Payments page too. Collectors see only those of their own people.
- Beside each payment is where the pledge stands now, not what was left at the time. That stays right after a void or a changed pledge.
- Pledges and payments are tied through the contributor, who has one pledge. They have no numbers of their own.

## 2026-12-27: Permissions are separate from roles, and collecting is a permission

From ticket [004](tickets/004-collecting-pledges.md):

- What a member may do is their role's permissions plus extra permissions given to them personally. Extras only add; they never take away.
- The owner and anyone with `roles.manage` can change roles and give extras. Nobody can give a permission they lack, or change their own extras.
- Three levels for contributions: collect (own people only), view (everyone), record (everyone, and the money). The treasurer sees everyone, because they record money from all sides.
- The Committee role sees only its own people, in existing events too. This replaces the 2026-12-26 rule that it sees all contributions.
- Only people who can record handle money. Collectors see who has paid.
- A pledge from a public link counts only after the member accepts it, because anyone can type anything into a public form.
- A person belongs to one member. If they pledge through two, they stay with the first until someone who can record moves them.
- Pledge link codes are stored readable, unlike invites, so members can copy them again. They open only an empty form.

## 2026-12-27: Lists are tables, and totals live on the dashboard

- The contributors page is a searchable, paged table with no summary cards. The dashboard shows pledged, received and still expected. This replaces the totals on the list from ticket [003](tickets/003-payments.md).
- The committee page has a tab each for members and roles, both as tables.
- Dates show a time wherever one is stored. The day a payment was received has none, so the time it was recorded is shown beside it.

## 2026-12-27: How payments work

From ticket [003](tickets/003-payments.md):

- A payment is never edited or deleted. A wrong one is voided with a reason, stays visible, and counts for nothing. The money record has to be trusted.
- Anyone with `contributions.record` can record and void. There is no separate permission for voiding.
- Someone can pay more than they pledged, or without a pledge. The extra is shown, and never reduces what others still owe.
- A contributor with any payment, even a voided one, cannot be deleted.
- Balances are calculated from payments, never stored.

## 2026-12-26: Secretaries cannot invite Committee members

The Committee role can see contributions and the Secretary role cannot, so the rule that nobody grants more access than they hold applies. The owner or Chairperson invites Committee members. From ticket [002](tickets/002-safety-net.md).

## 2026-12-26: Test access rules against a real database

From ticket [002](tickets/002-safety-net.md):

- Vitest runs the real rules and actions against Postgres, because the risk is in the queries. There are no browser tests yet.
- Tests use a separate `myknot_test` database in the same container, and refuse any database whose name does not end in `_test`.
- `npm run check` runs before each commit. There is no git hook, because work is committed one file at a time.

## 2026-12-26: How contributors and pledges work

From ticket [001](tickets/001-contributors.md):

- A contributor is a name and an optional phone, not an account. Most supporters won't sign up.
- Only roles with `contributions.view` see contributors and amounts. By default that leaves out Secretary and Member.
- Each contributor has one pledge, which can be edited.
- Amounts are whole Tanzanian shillings. There is no other currency.
- A phone number can appear once per event, so nobody is counted twice.

## 2026-12-26: Analyse tickets before writing code

Features get a ticket in `docs/tickets/` that the owner approves before building. A wrong paragraph is cheaper to fix than wrong code.

## 2026-12-15: Invite links are shown once

Only the token's hash is stored, so a database leak exposes no usable link. The cost: a lost link must be replaced by a new invite.

## 2026-12-15: Nobody can grant more access than they hold

Non-owners can assign only roles whose permissions they have themselves.

## 2026-12-14: One account per phone number

People sign in with a phone number and password. One account can join many events.

## 2026-12-13: The event is the tenant

Data is separated by `eventId` in one shared database.

## 2026-12-13: Ownership is not a role

The owner passes every permission check and can only be replaced by a transfer.
