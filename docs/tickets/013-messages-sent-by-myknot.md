# 013: Messages sent by myknot

- **Status:** draft (the owner asked for an analysis)
- **Phase:** 7, with the login codes. Follows [012](012-guest-reminders.md)
- **Created:** 2026-12-30

## Problem

In 012 a member sends each reminder from their own phone. That needs nothing but a tap, but somebody has to remember to do it. The owner asks how myknot could send messages itself, and whether that needs an event-based system.

## Short answer

- **No event-based system.** No RabbitMQ, Kafka or outside scheduler. 012 needs nothing in the background at all.
- For SMS: **one table of messages waiting to be sent, and one small program that sends them.** Postgres is the queue.
- An SMS provider does the sending. myknot decides who, what and when, and keeps the result.

## What exists today

Verified in the code: nothing runs in the background, no SMS provider is connected, the only service is Postgres, and `Event` has no date. Phase 7 already plans login codes by SMS, so a provider is needed then anyway.

Assumed: myknot will run on a server that stays on, where a second small program can run beside it. On a host that only runs during a visit, a timer has to call it instead.

## Why not an event-based system

| | Table in Postgres (recommended) | Message broker such as RabbitMQ | Send directly when the button is pressed |
|---|---|---|---|
| New things to run | One small program | A broker and the program | None |
| Saved together with the reminder | Yes, in one transaction | No, still needs a table to be safe | No |
| Survives a restart | Yes | Yes, when set up for it | No, the rest of the list is lost |
| "Send in 7 days", "cancel, they pledged" | A date and a status on the row | Awkward | Not possible |
| Shows what was sent | The same table | Needs a table | Needs a table |

A broker pays off when several separate services react to the same thing, or with far more messages than this. One event is about 900 messages in a month. The table can feed a broker later without changing the screens.

## How a message is sent

```
1. Something asks for a message   a member presses Send, or the daily check finds a guest who is due
2. A row is saved                 status "waiting", with the time it may go out
3. The sender picks it up         looks every few seconds, takes rows no one else has taken
4. It checks again                still a guest? not declined? daytime? within the limit?
5. The SMS provider gets it       its message number is kept: "sent"
6. The provider reports back      "delivered" or "failed", shown on the guest
```

| When this happens | Message | How |
|---|---|---|
| A member chooses guests and presses Send | First ask | Row saved at once |
| 7 days later, still no pledge | Second and last ask | Daily check, only if the event turned it on |
| The guest pledges, pays or says no | None | Waiting reminders are cancelled |
| Someone pledges | "Thank you, we have your pledge" | Later. Row saved together with the pledge |
| A payment is recorded | A receipt with the balance | Later. Row saved together with the payment |
| Pledge date is near, balance left | Balance reminder | Later. Daily check |
| Someone logs in with a code | The code | Sent directly, never stored in this table: codes are secret and can't wait |

These are ordinary function calls inside the action that already saves the pledge or payment.

## Rules that keep it safe

- **Never twice.** One row for each guest and reminder number, enforced by the database. If the provider doesn't answer, the message becomes "not sure" and is not repeated by itself: a missed reminder is better than a double one. Only a clear refusal, such as "busy", is tried again, three times at most.
- **Daytime only**, 9:00 to 19:00 in Tanzania. Anything later waits until morning.
- **A limit for each event**, and the cost shown before sending: "20 guests, about 800 TZS".
- **A way to stop.** Each reminder says how. A number that stopped is never sent reminders by any event.
- **No real SMS outside production.** Locally and in tests a pretend provider only marks the row.
- Phone numbers, texts and the provider's key are never logged. The report address checks that the report really comes from the provider.

## Cost

Beem's page lists 20 TZS for one SMS up to 10,000. Checked 2026-12-30 through a search, not with Beem.

- An SMS holds 160 plain characters. The first and last texts in 012 are longer and count as two, so SMS needs shorter ones.
- 300 guests, 3 reminders: 18,000 TZS with short texts, 36,000 with long ones.
- The sender name must be registered. Sources disagree: one says 14 days, another about $100 once. Ask the provider.

Sources: [Beem prices](https://beem.africa/coverage/), [sender name, time](https://smsala.com/country/tz/), [sender name, fee](https://esmsafrica.io/sender-id/tanzania), [Postgres as a queue](https://www.prisma.io/blog/you-dont-need-a-job-queue-postgres-already-has-skip-locked.md).

## Decisions needed

| # | Question | Recommendation | Why | Answer |
|---|---|---|---|---|
| 1 | Event-based system? | No. A table and a small sender | Above | |
| 2 | When is it built? | 012 now, this together with login codes in phase 7 | Guests can't open links before launch, and the provider is needed then anyway | |
| 3 | Who pays for SMS? | The event has a fixed number of free SMS, then stops. Selling more is a later question | myknot's cost can't run away | |
| 4 | Does it send by itself? | The first ask always by a person. Follow-ups by themselves only if the event turns it on, off at first | Nobody is surprised by a message in their name | |
| 5 | Who may send? | A new permission, `send_sms`, for one's own guests. Only the owner has it at first | It costs money | |
| 6 | Who is it from? | Sender name MYKNOT, and the member's name in the text | Guests must recognise somebody | |

## Proposed change

- **Data:** `Message`: event, guest, who asked for it, kind, reminder number, status, send after, attempts, provider's number, times. The text is made when it is sent. `Reminder` from 012 stays the record of asking; a message points to it.
- **Code:** `lib/messages/` with one way in (`queueMessage`) and one provider file, so the provider can be changed. `scripts/send-messages.ts` runs beside the app.
- **Screens:** "Send by SMS" beside WhatsApp, and on each guest "Waiting", "Delivered" or "Failed".

## Risks

| Risk | Prevention |
|---|---|
| Guests never agreed to SMS from a company | **Confirm the rule with the provider or TCRA before building.** If consent is needed, SMS only goes to people who pledged through a link and agreed there |
| The sender stops and nobody notices | The owner sees "Messages are not going out" when a row waits an hour in daytime |
| A bug sends to everyone | The limit for each event, and one switch that stops all sending |

## Acceptance checks

- [ ] 1. Pressing Send twice, or running two senders, gives each guest one SMS
- [ ] 2. A restart in the middle of a list loses nothing and repeats nothing
- [ ] 3. A guest who pledges while waiting gets no reminder
- [ ] 4. Nothing goes out at night, above the limit, or to a number that stopped
- [ ] 5. A failed SMS shows on the guest, and WhatsApp is offered instead
- [ ] 6. A member cannot send to another member's guest, or without `send_sms`, also through a direct call
- [ ] 7. Tests and local use never reach the provider

## Slices

1. **Send to one guest:** the table, the sender, the pretend provider, the status on the guest. Checks 2, 3, 6, 7. Planned.
2. **The real provider:** delivery reports, limit, daytime, stop, sending to many. Checks 1, 4, 5. Planned.
3. **Follow-ups by themselves:** the daily check and the switch on the event. Planned.

## Out of scope

WhatsApp sent by myknot, replies inside myknot, email, and messages about pledges and payments. They can use the same table later.

## Build notes

Filled in while building.
