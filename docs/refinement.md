# Refinement

What the requirements document (Wedding Contribution Platform FRD 1.0, 31 December 2026) asks for and myknot doesn't have yet. Compared with the code on 2026-12-31, not with these docs.

**Tick what should be built:** put an x between the brackets, `[x]`. Only ticked lines are built. A line without a tick is not planned, and nothing is lost by leaving it.

| | Must | Should and could | All |
|---|---|---|---|
| Done | 72 | 2 | 74 |
| Partly | 44 | 6 | 50 |
| Missing | 44 | 9 | 53 |
| Total | 160 | 17 | 177 |

- **Size:** S is about one small change, M one ticket, L a ticket with several slices.
- ⭐ is what Claude would build first: required by the document, useful in real use, and not against an earlier decision.
- ⚠️ reverses something the owner decided before. The line says what.

## Build order

The owner ticked 19 lines on 2026-12-31. A tick means chosen, not built; this table says what is built.

| Ticket | Lines | Status |
|---|---|---|
| [017](tickets/017-history-and-removing-members.md) History, pledge reasons, removing members | R12, R28, R30 | done |
| [018](tickets/018-wedding-status-and-details.md) Wedding status, details and dashboard | R1, R2, R3 | done |
| [019](tickets/019-groups-filters-and-imports.md) Groups, filters, imports, deactivating | R5, R8, R9, R10, R11 | done |
| [020](tickets/020-family-pledges.md) Family and group pledges | R15 | done |
| [021](tickets/021-notices-and-attention.md) Notices, milestones, what needs attention | R4, R24 | done |
| [022](tickets/022-reports-and-statements.md) Reports, downloads, statements | R32, R33, R34 | done |
| [023](tickets/023-email.md) Email | R26 | done |
| [024](tickets/024-safe-login.md) Safe login | R41 | done |

History comes first, because the others write to it. Reports come after everything they report on.

## The wedding and the dashboard

- [x] **R1. Wedding status and closing the collection** ⭐ (M). Active, closed, postponed, cancelled, archived. When closed, pledge links take no more pledges and everything stays readable. Today there is only "cancelled", which stops automatic messages. `WED-5, 8–10 PUB-7`
- [x] **R2. More wedding details** (S). Location, a description, a contact person and the accepted ways to pay. `WED-1, 3`
- [x] **R3. Date, deadline and status on the dashboard** ⭐ (S). They are only under Wedding details now. `DASH-1`
- [x] **R4. What needs attention, and what happened lately** ⭐ (M). On the dashboard: failed messages, who still has to be asked, overdue pledges, and the latest pledges, payments and messages. `DASH-5, 6`

## People

- [x] **R5. Groups** ⭐ (M). Family, friends, colleagues or your own, to filter by and with totals per group. `CON-2, 3, 11`
- [ ] **R6. Email, notes and a reference for a person** (S). Today: name, phone, language and collector. `CON-2`
- [ ] **R7. Invitation status** ⭐ (M). Not invited, invited, responded, declined, no answer. Someone who declines stays on record and isn't asked again. `CON-7`
- [x] **R8. Filters on the lists** ⭐ (S). By payment status on Contributors, and by invitation status on Guests. Today: search, sorting and collector. `CON-10`
- [x] **R9. Import Excel files, and choose which column is what** (M). Today: paste from Excel, or a CSV or contacts file, with titles recognised by themselves. `CON-4`
- [x] **R10. Choose what happens to duplicates in an import** (M). Update, skip or add anyway. Today they are always skipped, except that a missing pledge is filled in. `CON-5, 6`
- [x] **R11. Deactivate a person instead of deleting** (S). Today someone without payments is deleted for good. `CON-1`

## Pledges

- [x] **R12. Reason and history when a pledge changes** ⭐ (S). Who changed it, from what to what, and why. `PLG-6`
- [ ] **R13. Cancel or waive a pledge** ⭐ (M). With a reason. The rest is no longer owed and reminders stop. The messages for it are already written. `PLG-7, 9 NTF-14`
- [ ] **R14. Due date for a pledge, and overdue** ⭐ (M). Optional for each pledge, else the wedding's deadline. Shows who is late. `PLG-1, 9`
- [x] **R15. Family and group pledges** (L). One pledge for a group, split over its people, never counted twice. Needs R5. `PLG-13, 14`
- [ ] **R16. Goods and services** (M). Someone who gives a cow or the music, kept apart from the money. `PLG-15`
- [ ] **R17. Several pledges for one person** ⚠️ (L). Decided 2026-12-26: each person has one pledge, which can be changed. `PLG-12`

## Payments

- [ ] **R18. How, when and with which reference it was paid** ⚠️ (M). M-Pesa, Mixx by Yas, Airtel Money, HaloPesa, bank, cash, cheque; the day, the reference and a note. Decided 2026-12-28: a payment is only an amount. They could be optional, so recording stays quick. `PAY-2–4, 14`
- [ ] **R19. Warn about the same reference twice** (S). Going on anyway takes a reason. Today only a double click is stopped. Needs R18. `PAY-10`
- [ ] **R20. Check payments before they count** ⚠️ (L). One member records, another confirms or refuses with a reason. Decided 2026-12-28: what is recorded counts at once. It could be a choice for each wedding. `PAY-6–8, 16 ACL-5 REP-7`
- [ ] **R21. Proof of payment** (M). A picture or PDF kept with the payment. Needs a place to store files. `PAY-9 NFR-COMP-4`
- [ ] **R22. Refunds, and what to do with extra money** (M). Today a payment can be voided, and extra money is shown but not dealt with. `PAY-12, 17`
- [ ] **R23. Payments confirmed by the provider** (L). Straight from mobile money or the bank. Needs R18 and a contract with a provider. `PAY-15`

## Messages

- [x] **R24. Notices inside myknot, and goal milestones** (M). For the committee: new pledge, new payment, 25, 50, 75 and 100% of the goal. `NTF-1, 11, 23`
- [ ] **R25. Own quiet hours, limits and conditions** (S). Today fixed: 9:00 to 19:00, not the same message twice in 7 days, three reminders. `NTF-12, 22`
- [x] **R26. Email** (M). With its own subject and text. Needs an email account from you. `NTF-1, 10, 11`
- [ ] **R27. WhatsApp sent by myknot** (L). Today it opens in the member's own WhatsApp. Needs a business account, and texts approved by Meta. `NTF-1, 10, 24`

## Committee and history

- [x] **R28. Remove a member** ⭐ (S). They lose access at once, and their people go to someone else. Today a member's roles can be changed, but they can't be removed. `ACL-4`
- [ ] **R29. Hand the wedding to another owner** (S). Today the owner can't be changed. `ACL-8`
- [x] **R30. History of important changes** ⭐ (L). Who changed what and when: pledges, payments, access, roles and wedding details, with the old value. `ACL-7 WED-6, 7 NFR-SEC-10 NFR-OBS-4, 5`
- [ ] **R31. Warn when two people change the same thing** (S). Today the last one to save wins, except for message texts and access. `ACL-9`

## Reports

- [x] **R32. Reports** ⭐ (L). Contributors, pledges, payments and who still owes, by date, group and status, and a final summary. `REP-2–5, 8, 10–12`
- [x] **R33. Download as Excel, CSV or PDF** ⭐ (M). With its own permission. Best after R32. `REP-9 CON-13 NFR-COMP-2 NFR-PER-7`
- [x] **R34. Statement for one person** (S). Their pledge, payments, changes and balance on one page to print or send. Today a page inside myknot shows most of it. `REP-6`

## What supporters see

- [ ] **R35. Wedding page to share** (M). Couple, date, place, how to pay and a picture; you choose what shows. Today the pledge link shows only the wedding's name. `PUB-1, 2 WED-4, 11, 12`
- [ ] **R36. Tell us you paid, through the link** (M). A supporter types the amount and reference. It counts only after someone confirms it. Needs R20. `PUB-3, 8 PAY-5`
- [ ] **R37. See your own pledge and balance** (M). After a code by SMS. Needs real SMS. `PUB-4`
- [ ] **R38. Hide a person's name in public** (S). Nothing public shows names today, so this only matters if R35 lists supporters. Needs R35. `CON-12 PUB-6`

## Language and quality

- [ ] **R39. myknot itself in Swahili** (L). Only messages are in both languages. The pledge page could go first. `NFR-UX-5 NFR-I18N-3`
- [ ] **R40. Accessibility, browsers and speed measured** (M). A full check with keyboard and screen reader, in Safari, Firefox and Edge, and automatic tests of whole flows. `NFR-UX-6 NFR-COMP-1 NFR-MNT-4 NFR-PER-1, 2`

## Going online (already planned as phase 7, Launch)

- [x] **R41. Safe login** (M). Codes by SMS, a forgotten password, and limits on login attempts and public forms. Needs real SMS. `NFR-SEC-8 PUB-9`
- [ ] **R42. Hosting, backups and alarms** (L). HTTPS, protected storage, a tested backup, logs, and a warning when something fails. Needs a server and web address. `NFR-SEC-4, 5 NFR-REL-1, 4–6 NFR-OBS-1, 2, 6`
- [ ] **R43. How long data is kept** (M). When contacts and messages are deleted, and deleting a person's data when they ask. `NFR-SEC-11`

## Where myknot does it differently, on purpose

- **One currency.** Amounts are whole shillings. The document asks for a stored currency, and only TZS at first.
- **"Verified" means recorded.** A payment counts when a member records it, and a wrong one is voided. R20 would change that.
- **Email, WhatsApp Business and payment providers** need accounts that only the owner can open.
- **The budget** is in myknot and not in the document. It stays.

## Every requirement

| Requirement | Priority | In myknot |
|---|---|---|
| DASH-001 | Must | partly |
| DASH-002 | Must | done |
| DASH-003 | Must | done |
| DASH-004 | Must | done |
| DASH-005 | Should | missing |
| DASH-006 | Must | missing |
| DASH-007 | Must | done |
| DASH-008 | Should | done |
| WED-001 | Must | partly |
| WED-002 | Must | done |
| WED-003 | Must | partly |
| WED-004 | Must | missing |
| WED-005 | Must | missing |
| WED-006 | Must | partly |
| WED-007 | Must | partly |
| WED-008 | Must | missing |
| WED-009 | Should | partly |
| WED-010 | Must | missing |
| WED-011 | Must | partly |
| WED-012 | Should | partly |
| CON-001 | Must | partly |
| CON-002 | Must | partly |
| CON-003 | Must | missing |
| CON-004 | Must | partly |
| CON-005 | Must | partly |
| CON-006 | Must | partly |
| CON-007 | Must | partly |
| CON-008 | Must | done |
| CON-009 | Must | done |
| CON-010 | Must | partly |
| CON-011 | Must | missing |
| CON-012 | Must | missing |
| CON-013 | Should | missing |
| PLG-001 | Must | partly |
| PLG-002 | Must | done |
| PLG-003 | Should | done |
| PLG-004 | Must | done |
| PLG-005 | Must | done |
| PLG-006 | Must | partly |
| PLG-007 | Must | missing |
| PLG-008 | Must | done |
| PLG-009 | Must | partly |
| PLG-010 | Must | done |
| PLG-011 | Must | done |
| PLG-012 | Should | missing |
| PLG-013 | Should | missing |
| PLG-014 | Must | missing |
| PLG-015 | Could | missing |
| PAY-001 | Must | done |
| PAY-002 | Must | partly |
| PAY-003 | Must | missing |
| PAY-004 | Must | missing |
| PAY-005 | Should | missing |
| PAY-006 | Must | partly |
| PAY-007 | Must | missing |
| PAY-008 | Must | missing |
| PAY-009 | Must | missing |
| PAY-010 | Must | partly |
| PAY-011 | Must | done |
| PAY-012 | Must | partly |
| PAY-013 | Must | done |
| PAY-014 | Must | missing |
| PAY-015 | Should | missing |
| PAY-016 | Must | partly |
| PAY-017 | Must | partly |
| PAY-018 | Must | done |
| NTF-001 | Must | partly |
| NTF-002 | Must | done |
| NTF-003 | Must | done |
| NTF-004 | Must | done |
| NTF-005 | Must | done |
| NTF-006 | Must | done |
| NTF-007 | Must | done |
| NTF-008 | Must | done |
| NTF-009 | Must | done |
| NTF-010 | Must | partly |
| NTF-011 | Must | partly |
| NTF-012 | Must | partly |
| NTF-013 | Must | done |
| NTF-014 | Must | partly |
| NTF-015 | Must | done |
| NTF-016 | Must | done |
| NTF-017 | Must | done |
| NTF-018 | Must | done |
| NTF-019 | Must | done |
| NTF-020 | Must | done |
| NTF-021 | Must | done |
| NTF-022 | Should | partly |
| NTF-023 | Must | partly |
| NTF-024 | Must | missing |
| NTF-025 | Must | done |
| ACL-001 | Must | done |
| ACL-002 | Must | done |
| ACL-003 | Must | done |
| ACL-004 | Must | partly |
| ACL-005 | Must | missing |
| ACL-006 | Must | done |
| ACL-007 | Must | missing |
| ACL-008 | Must | partly |
| ACL-009 | Should | partly |
| REP-001 | Must | done |
| REP-002 | Must | missing |
| REP-003 | Must | missing |
| REP-004 | Must | missing |
| REP-005 | Must | missing |
| REP-006 | Must | partly |
| REP-007 | Must | missing |
| REP-008 | Must | missing |
| REP-009 | Must | missing |
| REP-010 | Must | partly |
| REP-011 | Must | missing |
| REP-012 | Must | missing |
| PUB-001 | Should | missing |
| PUB-002 | Must | partly |
| PUB-003 | Should | partly |
| PUB-004 | Should | missing |
| PUB-005 | Must | done |
| PUB-006 | Must | missing |
| PUB-007 | Must | missing |
| PUB-008 | Must | missing |
| PUB-009 | Should | partly |
| NFR-SEC-001 | Must | done |
| NFR-SEC-002 | Must | done |
| NFR-SEC-003 | Must | done |
| NFR-SEC-004 | Must | missing |
| NFR-SEC-005 | Must | missing |
| NFR-SEC-006 | Must | done |
| NFR-SEC-007 | Must | done |
| NFR-SEC-008 | Must | partly |
| NFR-SEC-009 | Must | done |
| NFR-SEC-010 | Must | missing |
| NFR-SEC-011 | Must | partly |
| NFR-SEC-012 | Must | done |
| NFR-PER-001 | Must | partly |
| NFR-PER-002 | Must | partly |
| NFR-PER-003 | Must | done |
| NFR-PER-004 | Must | done |
| NFR-PER-005 | Must | done |
| NFR-PER-006 | Must | done |
| NFR-PER-007 | Must | missing |
| NFR-REL-001 | Must | missing |
| NFR-REL-002 | Must | done |
| NFR-REL-003 | Must | done |
| NFR-REL-004 | Must | partly |
| NFR-REL-005 | Must | missing |
| NFR-REL-006 | Must | missing |
| NFR-REL-007 | Must | done |
| NFR-UX-001 | Must | done |
| NFR-UX-002 | Must | done |
| NFR-UX-003 | Must | done |
| NFR-UX-004 | Must | done |
| NFR-UX-005 | Must | partly |
| NFR-UX-006 | Must | partly |
| NFR-UX-007 | Must | done |
| NFR-UX-008 | Must | done |
| NFR-I18N-001 | Must | done |
| NFR-I18N-002 | Must | done |
| NFR-I18N-003 | Must | partly |
| NFR-I18N-004 | Must | done |
| NFR-I18N-005 | Must | done |
| NFR-MNT-001 | Must | done |
| NFR-MNT-002 | Must | done |
| NFR-MNT-003 | Must | done |
| NFR-MNT-004 | Must | partly |
| NFR-MNT-005 | Must | done |
| NFR-MNT-006 | Must | done |
| NFR-MNT-007 | Must | done |
| NFR-OBS-001 | Must | missing |
| NFR-OBS-002 | Must | missing |
| NFR-OBS-003 | Must | done |
| NFR-OBS-004 | Must | missing |
| NFR-OBS-005 | Must | missing |
| NFR-OBS-006 | Must | partly |
| NFR-COMP-001 | Must | partly |
| NFR-COMP-002 | Must | missing |
| NFR-COMP-003 | Must | done |
| NFR-COMP-004 | Must | missing |
