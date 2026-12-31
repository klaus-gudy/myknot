# 018: Wedding status, more details, and both on the dashboard

- **Status:** done (no owner review)
- **Phase:** Refinement: R1, R2, R3
- **Created:** 2026-12-31

## Problem

There is no way to say "we have stopped collecting". Pledge links go on taking pledges for ever. The only thing that can be said about a wedding is that it is cancelled. The date and the deadline are hidden under Wedding details.

## What exists today

`Event.cancelledAt`, set by a tick under Wedding details, stops automatic messages. `findWorkingLink` decides whether a pledge link opens. `getEventForMember` decides what a member may do.

## Decisions needed

| # | Question | Recommendation | Why | Answer |
|---|---|---|---|---|
| 1 | Which statuses? | Collecting, Closed, Postponed, Cancelled, Archived. No draft | A wedding nobody shared yet is already private | As recommended (chosen by Claude) |
| 2 | What does Closed stop? | Pledge links and reminders. Members can still record payments and pledges | Late money still arrives | As recommended (chosen by Claude) |
| 3 | Does the deadline close it by itself? | No | Many pay after the last day. Closing is one choice, and can be undone | As recommended (chosen by Claude) |
| 4 | What does Postponed stop? | Reminders tied to a date, and automatic reminders to guests. Links stay open | The dates are no longer right | As recommended (chosen by Claude) |
| 5 | What does Archived do? | Nobody can change anything, the owner included. Those who manage the event can open it again | It keeps the record as it was | As recommended (chosen by Claude) |
| 6 | Who sees date, deadline and status? | Every member, on the dashboard | They are no secret | As recommended (chosen by Claude) |
| 7 | Are people told about a postponement by themselves? | No. After saving, the page says which message to send | A wrong tick must not write to everyone | As recommended (chosen by Claude) |

## Proposed change

- **Data:** `Event.status` replaces `cancelledAt`. New: location, description, contact name and phone, ways to pay.
- **Permissions:** none new. `manage_event` changes the status. In an archived event everyone keeps only what lets them see things.
- **Screens:** status and new fields under Wedding details; date, last day and status on the dashboard; "not collecting any more" on a pledge link.

## Risks

An action that forgets the archive. Prevented in one place: `getEventForMember` takes the permissions away, and every action checks those.

## Out of scope

A public page with these details (R35).

## Acceptance checks

- [x] A closed, cancelled or archived wedding takes no pledges through a link, and the page says so
- [x] Payments can still be recorded when it is closed
- [x] Each status stops the automatic messages it should, also those already waiting
- [x] Nobody can change anything in an archived event, and everything can still be read
- [x] The dashboard shows date, last day and status to every member
- [x] The new details are saved, checked, and can be used in messages

## Build notes

- What each status stops is in one file, `lib/event-status.ts`. Messages already waiting are checked again when they are sent.
- `getEventForMember` takes the permissions away in an archived event, so no action needs its own check.
- Nobody is told by itself about a closed, postponed or cancelled wedding. Wedding details names the message to send.
