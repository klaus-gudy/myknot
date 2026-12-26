---
name: close-phase
description: Review a finished myknot ticket or phase against its acceptance checks and update the roadmap. Use when the user asks to close, finish or review a phase or ticket.
argument-hint: "[ticket or phase number]"
---

# Close a phase

Target: $ARGUMENTS

1. Read the phase in `docs/roadmap.md` and its tickets. List every acceptance check and "Done when" line.
2. Verify each one again, by test or in the running app. A tick left by an earlier session is a claim, not evidence.
3. Review the phase's changes for:
   - event data read or written without an `eventId` filter
   - actions missing a session, membership or permission check
   - differences between the ticket and what was built
4. Fix small problems inside the ticket's scope and check them again. Report anything larger instead of closing over it.
5. If every line passes, mark the ticket and phase `done` and update "Now" in the roadmap. If not, leave it `in progress` and list what is missing.
6. Update `docs/architecture.md` where facts changed, and `docs/decisions.md` for lasting choices. Move leftovers to "Unscheduled" in the roadmap.
7. Commit following the git rules in `../CLAUDE.md`. Don't push.
8. Report the evidence for each line, then the next phase. Suggest `/clear` before starting it.
