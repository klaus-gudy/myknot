# 023: Email

- **Status:** done (no owner review)
- **Phase:** Refinement, R26
- **Created:** 2027-01-02

## Problem

Some guests and contributors have no Tanzanian number that can get an SMS, or read email more. myknot doesn't keep an email address, and can only write SMS and open WhatsApp chats.

## What exists today

- One queue for messages (`Message`, `lib/messages/queue.ts`) and a sender beside the app (`npm run sms`). A provider that pretends until `.env` names a real one.
- Texts by language and version in `MessageText`, which already has a channel.
- `smsLimit` on the event, 0 until whoever runs myknot raises it.
- The variable `{{guest_email}}` exists but can't be used.

## Decisions needed

| # | Question | Recommendation | Why | Answer |
|---|---|---|---|---|
| 1 | Who may send email? | A permission of its own, `send_email`, in no role at first | Permissions decide everything here, and SMS works the same | As recommended (chosen by Claude) |
| 2 | How much may an event send? | `emailLimit`, 0 until whoever runs myknot raises it with `npm run email:allow` | Every event would share one mail account; one that sends too much gets it blocked for all | As recommended (chosen by Claude) |
| 3 | What does an email say before anyone writes one? | The SMS text, with the wedding's name as subject | Nothing has to be written twice, and no new Swahili has to be checked | As recommended (chosen by Claude) |
| 4 | Automatic messages? | SMS first. By email only to those who can't get an SMS | Nobody is written to twice about one payment | As recommended (chosen by Claude) |
| 5 | May two people share an address? | Yes | Families do. It is a sign of a duplicate in an import, not a proof | As recommended (chosen by Claude) |
| 6 | Which mail service? | Any, through SMTP | The owner can use what they have, and change later | As recommended (chosen by Claude) |

## Proposed change

- **Data:** `Contributor.email`, `Event.emailLimit`, `MessageText.subject`, `Message.subject`, channel `EMAIL`.
- **Permissions:** `send_email`: to one's own people only, like SMS. The address is seen by those who see the person's phone.
- **Screens:** email in the person's form, page and import; "Send by" in the message window; subject and text on a template's page; channel and subject in the list of sent messages.

## Risks

- A wrong person gets mail: outside production only `EMAIL_TEST_ADDRESSES` are reached.
- Sent twice: as with SMS, one that may have gone out is never sent again.
- A name or subject that adds mail headers: line breaks are taken out, and the library encodes the rest.
- The password or an address in a log: only kinds of errors are printed.

## Out of scope

- Seeing whether an email arrived or was opened. SMTP only says the mail service took it.
- Pictures and layout. Emails are plain text.
- A test email to oneself: members have no email address in myknot. The window shows the finished text.
- The automatic second and third reminder stay SMS only.

## Acceptance checks

- [x] An email address is checked, kept in small letters, shown, and read from an imported list
- [x] Someone with the permission emails one of their own people, and the subject and text are right
- [x] Without the permission, for another member's person, or past the limit, nothing is queued
- [x] A template's email has its own subject and text, with versions, and goes back to the SMS text
- [x] An automatic message goes by email only to those who can't get an SMS
- [x] Without settings nothing real is sent, and outside production only test addresses are reached

## Slices

### Slice 1: all of it

- **Status:** done

## Build notes

- `npm run sms` sends both, each with its own queue, so a mail account with a problem doesn't hold up SMS.
- The mail library reports a broken connection the same way before and after the text went out. So myknot connects and logs in first, at most every 5 minutes, and anything that breaks after that counts as "may have been sent".
- A bad address in an imported list stops that row, like a bad phone.
- No real email was sent: there is no mail account yet. What the mail service may answer was checked with made-up answers.
