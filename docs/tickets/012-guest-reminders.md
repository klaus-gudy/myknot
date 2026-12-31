# 012: Remind guests to pledge

- **Status:** closed. Its texts and dates are built in [014](014-message-templates.md), and WhatsApp from the member's own phone in [016](016-invite-guests-to-pledge.md)
- **Phase:** 4i
- **Created:** 2026-12-29

## Problem

A guest is someone the committee wants to ask, who hasn't pledged or paid yet. After an import the Guests page is a list of names and nothing more. Each member has to open WhatsApp, find the person, write a message, paste their link, and remember who was already asked. So people are forgotten, or asked twice, and nobody knows how far the asking has come.

The goal is a pledge, not a message sent. What helps someone say yes (judgment, not measured):

1. It comes from someone they know, not from an unknown sender.
2. It uses their name and says whose event it is and when.
3. It asks one clear thing, with an easy way to do it: the link, or just replying with an amount.
4. It says any amount is welcome, and that they can pay later.
5. It is asked again kindly after some days, with a date to answer by, and stops when they say no.

## What exists today

Verified in the code:

- Guests are `Contributor` rows without a pledge or a counted payment (`onList` in `lib/contributor-access.ts`). They have a name, a collector and usually a phone in international form. The demo event has 22 guests, 2 without a phone.
- Every member with `share_pledge_link` can have one link (`PledgeLink`, `/p/[code]`). A guest who pledges there with the same phone becomes a contributor by themselves and stays with their collector (`submitPledge`).
- "My link" already has "Send on WhatsApp", with one English message, without a name or a recipient (`components/pledges/my-link-dialog.tsx`). The invite dialog already opens a chat with one number.
- **An event has a name and no date** (`Event` in the schema). There is no event settings page.
- Nothing records that someone was asked. Nothing runs by itself on a schedule, and no message provider is connected.
- The link uses the address of the page it was made on. Until myknot is online (phase 7), that is localhost and guests can't open it.

Assumed: most guests use WhatsApp, and Swahili suits most of them.

## Ways to send

Prices found on 2026-12-29, for 300 guests reminded 3 times (900 messages). Check them again before paying for anything.

| | A. The member sends from their own WhatsApp | B. SMS sent by myknot | C. WhatsApp sent by myknot |
|---|---|---|---|
| How | myknot opens the chat with the message written. The member presses send | A provider such as Beem or NextSMS | Meta's business platform |
| The guest sees | A message from someone they know | A sender name, such as MYKNOT | An unknown business |
| Cost | Nothing | 14 to 25 TZS each: about 13,000 to 23,000 TZS. Double if the text needs two SMS | About $0.0225 each as marketing: about $20 |
| Work for the member | One tap and send for each guest | None | None |
| Needed first | Nothing | Phase 7, an account, a registered sender name (one to four weeks) | Phase 7, a business account, approved message texts, the guest's permission |
| Permission from the guest | A personal message between people who know each other | Sources say marketing SMS need consent and a way to stop. **Not confirmed in the official text** | Meta requires it before the first message |
| Known if it arrived | No, only that the chat was opened | Yes | Yes |

Imported guests never agreed to hear from a company, which makes B and C the wrong start. A is also the most convincing one.

Sources: [WhatsApp links](https://faq.whatsapp.com/5913398998672934/), [WhatsApp consent](https://developers.facebook.com/documentation/business-messaging/whatsapp/getting-opt-in), [WhatsApp prices, from a third party](https://www.useinvent.com/whatsapp-pricing/tanzania), [SMS prices, an undated post](https://dev.to/alphaolomi/bulk-sms-provider-in-tanzania-1dj4), [SMS rules, from a vendor](https://esmsafrica.io/sms-regulations/tanzania), [data protection](https://www.clydeco.com/en/insights/2025/08/what-does-consent-look-like).

## Decisions needed

| # | Question | Recommendation | Why | Answer |
|---|---|---|---|---|
| 1 | How are reminders sent? | From the member's own WhatsApp, or SMS from their own phone. Automatic SMS later, as its own ticket | Free, personal, needs no company account, works before launch | |
| 2 | In which language? | Swahili first, English as the other choice, changed with one tap | Most guests | |
| 3 | Who writes the message? | myknot has three ready texts. The member can change the words in WhatsApp before sending. Changing the event's texts needs `manage_event` | Quick to start, and still personal | |
| 4 | Whom may a member remind? | Only their own guests, with a new permission `remind_own_guests`. Roles that share a pledge link start with it | The message must come from someone the guest knows. Nobody remotely reminds another member's people | |
| 5 | How often? | myknot suggests a guest again after 7 days, and stops suggesting after 3 reminders. It warns, but doesn't forbid | Asking too much loses the pledge and the friendship | |
| 6 | What if someone says no? | "Not contributing" in the guest's menu. They are no longer suggested, and it can be undone | Respects the answer without deleting them | |
| 7 | Add the event's date and a "pledge by" date? | Yes, both optional. A text leaves out what isn't filled in | A date is the best honest reason to answer now | |
| 8 | Is the link used before myknot is online? | Until then the text asks them to reply with an amount, and the member uses "Add pledge" | A link that doesn't open costs trust | |

## The messages

Drafts. A Swahili speaker has to read them before they are used. `{…}` is filled in; a sentence whose value is missing is left out.

**1. First ask**
> Habari {name}, ni {member}. Tunaandaa {event}, itakayofanyika {date}. Tungefurahi sana ukiwa sehemu ya maandalizi. Unaweza kuahidi kiasi chochote hapa, na kulipa baadaye: {link}

> Hello {name}, it's {member}. We are preparing {event} on {date} and would love you to be part of it. You can pledge any amount here and pay later: {link}

**2. After 7 days**
> Habari {name}, nakukumbusha kwa upole kuhusu {event}. Ahadi yako, kubwa au ndogo, inatusaidia kupanga vizuri. Itachukua dakika moja: {link}

> Hello {name}, a gentle reminder about {event}. Your pledge, big or small, helps us plan well. It takes one minute: {link}

**3. Last one**
> Habari {name}, tunakamilisha bajeti ya {event} tarehe {pledge by}. Kama ungependa kuchangia, tafadhali tuma ahadi yako kabla ya hapo: {link}. Kama haiwezekani kwa sasa, hakuna shida. Asante!

> Hello {name}, we are closing the budget for {event} on {pledge by}. If you would like to contribute, please send your pledge before then: {link}. If you can't right now, that's fine. Thank you!

Without a link, the last part becomes "Nijibu tu kwa kiasi ungependa kuahidi" / "Just reply with the amount you'd like to pledge".

Never: what others gave, a list of who hasn't pledged, a made-up deadline, or an amount they "should" give.

## Proposed change

- **Data:** `Reminder` (event, guest, who, when, which text, WhatsApp or SMS). Never the text or the phone. `Contributor.declinedAt`. `Event.date` and `Event.pledgeBy`, both optional.
- **Permissions:** `remind_own_guests`, which brings `see_own_guests` and `share_pledge_link`. A migration gives it to untouched default roles.

| | Reminds | Sees when guests were last reminded |
|---|---|---|
| Owner | own guests | everyone's |
| Treasurer | own guests | everyone's |
| Chairperson, Committee | own guests | own |
| Secretary, Member | no | no |

- **Screens:**
  - Guests: "Remind" first in the three-dot menu, "Reminded 3 days ago" under the name, and one filter: everyone, to remind now, waiting, not contributing.
  - "Remind guests" goes through everyone due, one after another: see the text, open WhatsApp, next. On a phone, 20 guests should take a few minutes.
  - No phone number: "Add a phone number to remind them". Nobody due: "Everyone has been asked".
  - Opening the chat counts as reminded, with "Undo", because WhatsApp doesn't tell whether it was sent.

## Risks

| Risk | Prevention |
|---|---|
| **A guest feels pressured or spammed** | Decisions 5 and 6, and texts that accept a no |
| Someone who just pledged is reminded | The list is read again when the next guest is shown. Only guests can be reminded |
| It says "reminded" but nothing was sent | The words "Opened in WhatsApp", and "Undo" |
| WhatsApp blocks a member who sends too many | One at a time by hand. Never a tool that sends for them |
| A member reminds another's guest through a direct call | The guest is looked up with the scope of `remind_own_guests`. Tested |
| Guests without a collector are reminded by nobody | Those who see everyone's guests are told how many there are, to move them to a member |
| The guest pledges with another phone and shows twice | Exists today. The text can ask for the number the message came to |

## Out of scope

- Sending by myknot itself. SMS is built in [013](013-messages-sent-by-myknot.md), which the owner chose to do first. This ticket needs nothing in the background.
- Reminding contributors to pay their balance. The likely next step, with the same parts.
- A link for each guest that already knows their name. It could raise pledges, but shows a name to anyone who has the link.

## Acceptance checks

- [ ] 1. A member opens WhatsApp for their own guest, with the right number, name, event and link in the text
- [ ] 2. The guest then shows when they were reminded and by whom, and "Undo" takes it back
- [ ] 3. The first, second and third reminder use their own text, in Swahili or English
- [ ] 4. A text without a date or a link reads well, with no empty places
- [ ] 5. "Remind guests" shows only guests who are due: with a phone, not declined, not reminded in 7 days, fewer than 3 reminders
- [ ] 6. A guest who pledges meanwhile is skipped
- [ ] 7. "Not contributing" takes someone off the list, and can be undone
- [ ] 8. A member cannot remind, undo or decline for another member's guest, also through a direct call
- [ ] 9. A Secretary and a Member see nothing of reminders
- [ ] 10. It works at 375px, and no phone number or text is stored with a reminder or logged

## Slices

### Slice 1: remind one guest

- **Result:** "Remind" opens WhatsApp or SMS with a ready text, and the guest shows when they were asked.
- **Touches:** schema, permissions, `lib/reminders.ts`, an action, the guest's menu and row.
- **Checks:** 1, 2, 3, 8, 9
- **Status:** planned

### Slice 2: go through everyone due

- **Result:** a member reminds all their guests one after another, and those who said no are left alone.
- **Touches:** the filter on Guests, the "Remind guests" steps, `declinedAt`.
- **Checks:** 5, 6, 7, 10
- **Status:** planned

### Slice 3: dates and own words

- **Result:** the event has its date and a "pledge by" date, and its texts can be changed.
- **Touches:** a small event settings page behind `manage_event`.
- **Checks:** 4
- **Status:** planned

## Build notes

Filled in while building: surprises, and changes from the plan.
