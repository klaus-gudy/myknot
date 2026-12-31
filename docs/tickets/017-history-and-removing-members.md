# 017: History of changes, pledge reasons, removing members

- **Status:** done (no owner review)
- **Phase:** Refinement: R12, R28, R30
- **Created:** 2026-12-31

## Problem

A pledge can be lowered and nobody can tell who did it or why. Access, roles and wedding details change without a trace. A member who stops helping can't be removed: they keep seeing people and money.

## What exists today

Payments, spending and message texts keep who and when by themselves. `PledgeRequest` keeps what was sent through a link. Nothing else is kept. `MembershipStatus.LEFT` exists, and `getEventForMember` lets only active members in, but no action sets it.

## Decisions needed

| # | Question | Recommendation | Why | Answer |
|---|---|---|---|---|
| 1 | Who sees the history? | A new permission, "See the history of changes", which no role starts with. It brings seeing everyone's people, payments, budget, members, roles and templates | The history tells all of that | As recommended (chosen by Claude) |
| 2 | Who sees why a pledge changed? | Whoever sees the person, on their page | It explains a number they already see | As recommended (chosen by Claude) |
| 3 | When is a reason needed? | When a pledge that was there changes, up or down. Not for a first pledge, and not through a pledge link | The document asks for it both ways; supporters owe no reason | As recommended (chosen by Claude) |
| 4 | Who may remove a member? | A new permission, "Remove members", which no role starts with. Nobody can remove the owner, themselves, or someone who may do more than they | Same rule as for giving roles | As recommended (chosen by Claude) |
| 5 | What happens to a removed member's people? | Whoever may move people chooses a member, otherwise they become "Not assigned" | Nothing is lost, and nobody gets people by accident | As recommended (chosen by Claude) |
| 6 | Are old and new phone numbers kept? | No, only that the number changed | The history stays when a person is deleted | As recommended (chosen by Claude) |

## Proposed change

- **Data:** `Activity`: event, who, kind, the name of what it was about at the time, before and after, reason. Never edited. The pledges already sent through links are copied in.
- **Permissions:** `see_history`, `remove_members`. Only owners have them until they give them.
- **Screens:** History page in the menu, with a filter by area. "Pledge history" on a person's page replaces "Pledges sent through a link". A reason field appears when an existing pledge is changed. Committee rows get a three-dot menu with Access and Remove.

## Risks

- The history leaks what a member may not see. Prevented by decision 1.
- A change is saved without its history. Prevented by writing both in one transaction. Message texts and rules are the exception: they are written just after.

## Out of scope

Leaving by oneself, handing the wedding to another owner (R29), and history from before this was built, except for link pledges.

## Acceptance checks

- [x] Changing a pledge without a reason is refused, and with one shows who, from, to and why
- [x] The history shows changes to people, pledges, payments, budget, access, roles, wedding details and automatic messages
- [x] A member without the permission cannot open the history, and nobody sees another event's
- [x] A removed member loses access at once, their link and open invites stop, and their people go where chosen
- [x] Nobody can remove the owner, themselves or someone with more access

## Build notes

- "Changed the roles" shows what was added and removed, not both full lists: a role can allow dozens of things.
- The history of a person is kept under their name after they are deleted.
