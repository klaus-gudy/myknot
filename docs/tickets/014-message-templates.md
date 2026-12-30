# 014: Message templates in English and Swahili

- **Status:** done (no owner review)
- **Phase:** 4j, before Budget: the owner allowed changing the order of the phases for this
- **Created:** 2026-12-30

## Problem

The texts myknot sends are written in the code (`lib/messages/texts.ts`). A committee can't change a word, there are only three of them, and nothing is said to people who pledged or paid. The owner wants committees to manage every message themselves, in English and Swahili, and myknot to decide when each goes out.

## What exists today

Verified in the code:

- From [013](013-messages-sent-by-myknot.md): a queue (`Message`), a sender that never sends twice, a limit for each event, daytime only, one provider (Notify Africa, SMS). These already cover most of "delivery and retry".
- Three reminder texts in two languages. The language belongs to the message, not the person. The sent text is not kept.
- An event has a name only: no couple, date, place, deadline or target.
- A payment counts when it is recorded. It can only be voided. There is no submitting, proof, checking, rejecting or refunding, and no method or reference.
- A pledge has an amount. There is no due date of its own, cancelling or waiving.
- People have a name and a phone. No email, no groups, no language.
- No email provider, no WhatsApp Business account, no notices inside myknot.

So of what the specification lists, part can be sent today and part describes things that never happen in myknot yet.

## Decisions needed

| # | Question | Recommendation | Why | Answer |
|---|---|---|---|---|
| 1 | What about templates for things myknot can't do yet? | Write every one of them, show them as "Can't be sent yet" with the reason, and refuse to send them | The catalogue is complete, and nobody waits for a message that never comes | As recommended (chosen by Claude) |
| 2 | Where do the original texts live? | In the code. The database holds only what an event changed or added | An event can never change another's text, and a better original reaches everyone who didn't change it | As recommended (chosen by Claude) |
| 3 | And the variables? | In the code | Each needs code to find its value, so a row in a table would do nothing alone. The specification allows this | As recommended (chosen by Claude) |
| 4 | Keep the exact text that was sent? | Yes. This replaces the rule from 013 that the text is not stored. The phone number still isn't | The specification asks for it | Yes (owner) |
| 5 | Who may do this at first? | Only the event owner. Six new permissions, which no role starts with | Less access, and easy to add | As recommended (chosen by Claude) |
| 6 | Are automatic messages on at first? | No. Each is turned on by the event | They cost money and speak in the committee's name | As recommended (chosen by Claude) |
| 7 | When is a pledge due? | On the event's contribution deadline, the same for everyone | There is no date for each pledge, and one deadline is how committees announce it | As recommended (chosen by Claude) |
| 8 | What can a rule set? | What starts it, how many days before or after, which template, on or off. The conditions belong to the template's audience. Daytime, three tries and one message for each occasion are the same for all | Free conditions would be a small programming language, and easy to get wrong | As recommended (chosen by Claude) |
| 9 | Which channels first? | SMS. The tables hold a channel, so WhatsApp and email can be added without changing them | SMS has an account. The others need one from the owner | As recommended (chosen by Claude) |
| 10 | A text missing in one language? | Send the other language. Missing in both: nothing is sent, and it says so | The specification asks for it | Yes (owner) |

## Proposed change

### How it fits together

| Part | Answers | Where |
|---|---|---|
| Trigger | What happened | `lib/messages/triggers.ts` |
| Rule | Whether and when to send | table `MessageRule` |
| Template | What to say | `lib/messages/catalogue.ts`, and tables `MessageTemplate` and `MessageText` |
| Variables | With which facts | `lib/messages/variables.ts`, `values.ts` |
| Queue and sender | How it goes out | 013 |
| History | What went out | table `Message` |

### Data

- `Event`: bride, groom, wedding date, time, place, contribution deadline, target, payment instructions, payment phone, bank details, committee name, language, cancelled. All optional.
- `Contributor.language`: English, Swahili or not known.
- `MessageTemplate`: event, key, name, category, audience, on or off, archived. Only for changed and own templates. One for each event and key.
- `MessageText`: template, channel, language, version, text, who, when. Rows are only added, so the highest version is the current one and the history is free. An empty text means "back to the original".
- `MessageRule`: event, trigger, days, template, on or off. One for each event, trigger and number of days.
- `Message` gets channel, template, version, exact text, what started it, and an occasion key that is unique in the event. The same occasion can't queue two messages.

### Variables

`{{guest}}`, or `{{guest|default:Rafiki}}` when a value may be missing. Nothing else is understood: no conditions, no code. A template is refused when it has an unknown variable, one that doesn't fit its audience, or one myknot has no data for. When a value is missing for one person and there is no default, that person gets nothing, and the member sees which one is missing.

### Audiences

| Audience | Checked again just before sending |
|---|---|
| Guests | still hasn't pledged or paid |
| Contributors | still a contributor |
| Those who owe | something is still owed |
| Those who paid in full | nothing is owed |
| Whoever made a payment | the payment still counts |
| Whoever's payment was voided | it is voided |
| Committee | can't be sent yet |

### Permissions

| Tag | On screen | Brings |
|---|---|---|
| `see_templates` | See message templates | |
| `edit_templates` | Edit message templates | `see_templates` |
| `manage_message_rules` | Choose which messages are automatic | `see_templates` |
| `see_own_messages` | See messages to their own people | seeing their own people and payments |
| `see_all_messages` | See messages to everyone | seeing everyone's |
| `send_sms` | Send SMS to their own people | exists; now also contributors |

Default roles and existing events: only the owner has them. The wedding details need `manage_event`, which the Chairperson has.

A text with totals or payments can only be sent by someone who may see those, because the preview shows them.

### Screens

- **Messages** in the menu, with three parts: Templates, Automatic, Sent.
- **Wedding details** in the menu, for `manage_event`.
- **Send SMS** on Guests as before, and now on Contributors, with a choice of template.
- Empty, "nothing found", "can't be sent yet" and "missing" states for each.

## Risks

| Risk | Prevention |
|---|---|
| **An outdated or wrong text reaches people** | Facts are read, and the audience checked, just before sending. A missing value stops the message |
| Automatic messages use up the credits | Off at first, the event's limit, one message for each occasion |
| Turning on "7 days after the deadline" late sends to everyone at once | A dated rule only acts on its own day |
| A payment sends two texts | When it completes the pledge, only "paid in full" is sent if that is on |
| Someone types other people's phones in a pledge link to have them texted | One text for each person and occasion, 60 pledges an hour for a link, the limit. A real check comes in phase 7 |
| A template shows a member what they may not see | See Permissions |
| Swahili texts read badly | **A Swahili speaker has to read `catalogue.ts` before real use** |

## Out of scope

Planned next, in this order (see Build order): goal and share reached, notices to the committee, WhatsApp, email. Waiting for features of their own: checking payments, refunds, waiving a pledge, groups, a person's own due date.

## Acceptance checks

- [x] 1. Variables are filled in, with defaults; unknown, misplaced and unfinished ones are refused with a clear message
- [x] 2. Amounts, dates and percentages read right in both languages
- [x] 3. No text with a missing value or without words is ever sent
- [x] 4. Every template in the specification exists in both languages, passes its own checks, and says so when it can't be sent yet
- [x] 5. Changing, turning off or archiving a template in one event changes nothing in another
- [x] 6. Every change is kept with who and when, and an earlier one can be brought back
- [x] 7. A person gets their own language, else the event's, else the one that exists; the sender can choose another
- [x] 8. The exact text sent stays in the history after the template changes
- [x] 9. The same occasion never sends twice, also when it is handled twice
- [x] 10. Someone who pays in full gets no reminder that was waiting
- [x] 11. An automatic message uses the facts of the moment it is sent
- [x] 12. A member without the permission cannot see, change or send, also through a direct call, nor reach another event's template
- [x] 13. It works at 375px

## Build order

The goal: a committee can thank, inform and remind its people in its own words, without a change in the code. There is one builder and no fixed end date, so this is an order and not a calendar.

| Priority | Slice | Size | Needs |
|---|---|---|---|
| P0 | 1. Templates and wedding details | L | |
| P0 | 2. Sending from templates, and what was sent | L | 1 |
| P0 | 3. Automatic messages | M | 2 |
| P1 | 4. Goal and share reached, notices to the committee inside myknot | M | 3 |
| P1 | 5. WhatsApp from the member's own phone ([012](012-guest-reminders.md)) | S | 1 |
| P2 | 6. Email | M | an email account from the owner |
| P2 | 7. WhatsApp Business, with texts approved by Meta | L | a business account, and guests' permission |
| P2 | The features behind the templates that can't be sent yet | L | tickets of their own |

If something has to give, it is taken from the bottom. This ticket ends with slice 3; the rest get tickets of their own.

## Slices

### Slice 1: templates and wedding details

- **Result:** the committee reads, changes, previews and brings back every text, adds its own, and fills in the wedding details.
- **Checks:** 1, 2, 4, 5, 6
- **Status:** done

### Slice 2: sending from templates

- **Result:** guests and contributors are sent any template by hand, in their language, and the exact text is kept.
- **Checks:** 3, 7, 8, 10
- **Status:** done

### Slice 3: automatic messages

- **Result:** pledges, payments, the deadline and the wedding day send their message by themselves, once.
- **Checks:** 9, 11, 12, 13
- **Status:** done

## Build notes

- **The channel is not a filter on the list.** There is only SMS, so it would have one choice. The tables hold a channel.
- **Rules can't change the number of tries, the quiet hours or the conditions**, as decided in 8. They are the same for all messages.
- **An automatic message that can't go out is kept in the history**, with why: a value was missing, or the event had no SMS left. Trying it on the demo event showed that people were left out without a word. The occasion is over then, also if someone fixes it an hour later.
- **When the SMS run out in the middle of a day's messages, some people get theirs and the rest don't.** Automatic says how many are left. Sending by hand is still all or nothing.
- **A payment that completes the pledge** sends only "paid in full", if that is on. If that one can't go out, the normal thanks is tried.
- Reminding guests uses the first three templates, so the committee can change those too. The language now comes from the person or the event; before, the sender always chose it.
- The rule that letters with accents become plain ones is gone: names keep them. Such an SMS holds 70 characters instead of 160, and the editor counts that.
- A lookup by name found JavaScript's own words, such as `{{constructor}}`. Found by a test, and fixed.
- The preview in the editor uses made-up facts. The preview before sending uses the first person's real ones.
- "Send me a test" goes only to the member's own phone, and uses the event's SMS.
- The goal (`Event.target`) is used only in messages. The "Budget target" card on the dashboard still says "not set yet"; phase 5 decides whether they are the same number.

Checked in the browser on the demo event with the pretend sender: a wrong goal, an unknown variable, adding a variable, saving, the history, two rules and a double one, sending to 23 people, a countdown to 401 people with 77 SMS left, 375px, and a member without permission. Everything it left was removed.

Not checked: a real SMS (013, check 8), and **the Swahili texts, which a Swahili speaker has to read before real use.**
