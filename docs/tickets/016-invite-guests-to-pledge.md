# 016: Invite guests to pledge

- **Status:** done
- **Phase:** 4k
- **Created:** 2026-12-31

Status moves `draft` → `approved` → `in progress` → `done`. Claude approves its own tickets; answers it chose are marked "(chosen by Claude)".

## Problem

The Guests page is a list of people to ask, but asking them takes work. A member copies "My link", opens WhatsApp, finds each person and writes to them. "Send SMS" does it for all of them at once, but only in events that were allowed SMS, and nobody can say "these five".

The owner asked for this: choose "Invite to pledge" in a guest's menu, or pick several people and send them a pledge link together.

## What exists today

Verified in the code:

- `queueMessages` (`lib/messages/queue.ts`) sends to one of the member's own guests or to all of them. It knows who was asked in the last 7 days, who was asked 3 times, who has no phone and who said no.
- The three texts for guests end with `{{how_to_pledge}}`: the member's pledge link, or their phone number while myknot has no public address (`APP_URL`) or the member has no link.
- Each member with `share_pledge_link` can have one link. Chairperson, Treasurer and Committee start with that permission.
- SMS take `send_sms`, which no role starts with, and an `Event.smsLimit` above 0. All events but the demo one have 0, so there "Send SMS" doesn't show at all.
- `Message` has a channel, with SMS as its only value.
- Ticket [012](012-guest-reminders.md) analysed sending from the member's own WhatsApp and was never built. This ticket builds that part, so 012 is closed.

## Decisions needed

| # | Question | Recommendation | Why | Answer |
|---|---|---|---|---|
| 1 | One guest or several? | Both: in the menu, with checkboxes, or everyone who is due | Asked for | The owner's |
| 2 | How is it sent? | SMS where the event may send them, and WhatsApp from the member's own phone everywhere | Without WhatsApp nothing could be sent in almost every event. It is free and comes from someone they know | As recommended (chosen by Claude) |
| 3 | WhatsApp to several people? | One after another: myknot opens each chat with the text written, the member presses send | WhatsApp has no other way without a business account, and blocks people who use tools for it | As recommended (chosen by Claude) |
| 4 | Whose guests? | Only the member's own, also for the owner | The message and the link are in the member's name. Replaces nothing: SMS already work so | As recommended (chosen by Claude) |
| 5 | Which permission? | SMS: `send_sms`, as today. WhatsApp: `share_pledge_link` | It is sharing one's own link, which they may already do by hand. No new permission | As recommended (chosen by Claude) |
| 6 | No link yet? | One is made when they open the invitation | Otherwise the text has no link and nobody knows why | As recommended (chosen by Claude) |
| 7 | Asking someone again within 7 days? | Possible one by one. Several at once leaves them out and says how many | As SMS do now | As recommended (chosen by Claude) |
| 8 | What counts as invited in WhatsApp? | That the chat was opened. The page says "Opened in WhatsApp" | WhatsApp doesn't tell whether it was sent | As recommended (chosen by Claude) |
| 9 | "Send SMS" on Guests? | Becomes "Invite to pledge". Contributors keeps "Send SMS" | Two buttons for the same thing would confuse | As recommended (chosen by Claude) |
| 10 | Who may mark a guest "Don't message"? | Also those who only invite on WhatsApp, for their own guests | Whoever asks people must be able to respect a no. Before, it took `send_sms` | As recommended (chosen by Claude) |

## Proposed change

- **Data:** `MessageChannel` gets `WHATSAPP`. Opening a chat adds a `Message` with the exact text, without a phone, that uses 0 SMS.
- **Permissions:** none new; see decision 5.
- **Screens:**
  - Guests: "Invite all" at the top for everyone who is due ("Invite all mine" for those who also see others' guests), first in the menu of one's own guests, and in a bar at the bottom once someone is ticked.
  - The dialog has the way to send, the message, the language and a preview. For several people on WhatsApp it goes through them one by one, with "Skip".
  - Under a guest's name: "Opened in WhatsApp today".
  - Messages → Sent shows these too.
  - Nobody to invite: it says why. While myknot has no public address: it says that the link is left out.

## Risks

| Risk | Prevention |
|---|---|
| Another member's guest is invited through a direct call | Every query is limited to the event and to the member's own guests. Tested |
| Someone pledged while the member goes through the list | Each person is read again when it is their turn, and skipped |
| People are asked too often | The same 7 days and 3 times count for SMS and WhatsApp together |
| A link that opens nothing | The link is in the text only when `APP_URL` is a public address |
| Recording WhatsApp uses up SMS | It counts as 0. Tested |

## Out of scope

WhatsApp sent by myknot itself, inviting other members' guests, a link that already knows the guest's name, and inviting contributors.

## Acceptance checks

- [x] 1. "Invite to pledge" in a guest's menu opens WhatsApp with the right number and text, and the guest shows that
- [x] 2. Several ticked guests are invited together, by SMS at once or on WhatsApp one by one; the ticks stay while paging and searching
- [x] 3. The button at the top does it for everyone who is due
- [x] 4. Guests asked in the last 7 days, without a phone, or who said no are left out of several, and counted
- [x] 5. Someone who pledged meanwhile is skipped
- [x] 6. The text has the member's own link once myknot has a public address; a member without a link gets one
- [x] 7. WhatsApp uses no SMS and works in an event without any
- [x] 8. SMS take `send_sms`, WhatsApp takes `share_pledge_link`; nobody reaches another member's or another event's guests
- [x] 9. It works at 375px

## Slices

### Slice 1: Invite one or many

- **Result:** a member invites one, several or all of their guests, by SMS or from their own WhatsApp.
- **Touches:** schema, `lib/messages/`, `app/actions/{messages,pledges}.ts`, the Guests page, the SMS dialog, Messages → Sent
- **Checks:** all
- **Status:** done

## Build notes

- `share_pledge_link` brings seeing one's own contributors but not one's guests, so WhatsApp also takes seeing one's guests (`mayUseWhatsApp`).
- The link is made only once `APP_URL` is a public address. Before that no text would use it.
- A second click on the same chat within a minute isn't kept, as it would count as the next reminder.
- The ticks are remembered in `guests/layout.tsx`, because a page is made anew for each search and page number.
- Check 6 is confirmed by tests with a made-up public address. It can't be tried for real before Launch.
- In the browser the WhatsApp link was stopped before it opened, so its address and text were checked and WhatsApp itself was not.
