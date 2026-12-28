---
name: build-slice
description: Build a myknot ticket slice by slice, checking each in the running app and committing it, without stopping between slices. Use when the user asks to build, implement or continue a ticket or slice.
argument-hint: "[ticket number] [slice number]"
---

# Build a ticket's slices

Target: $ARGUMENTS. With a slice given, build only that one. Otherwise build every slice that is not done, in order, one at a time.

1. Read the ticket. If it is still `draft`, fill any empty answer with the recommended one, marked "(chosen by Claude)", and set it to `approved`.
2. Run `git status`. Leave changes you didn't make alone, and keep them out of your commits.
3. Set the ticket and slice to `in progress`.
4. Read the matching guide in `node_modules/next/dist/docs/` before using a Next.js API you haven't confirmed for this version.
5. Build one slice at a time. Work from the data outwards: schema, `lib/`, action, screen. Put anything else you notice in the ticket's build notes.
6. If the plan turns out to be wrong in a way that changes data, access or scope, don't stop: choose the option that gives less access, keeps more data and is easier to undo. Correct the ticket and record the change and the reason in its build notes. Handle smaller surprises and note them.
7. Check it:
   - `npx tsc --noEmit`, `npm run lint`, and `npm test` if that script exists.
   - Try the slice in the browser at http://localhost:4100, including one failure and one "not allowed" case. Check new screens at phone width (375px) too.
   - Use throwaway test records and delete only those afterwards.
8. Tick only the acceptance checks you saw pass. Mark the slice `done` when all its checks pass. If one can't be made to pass, leave the slice `in progress`, note why, and go on with the slices that don't depend on it.
9. Commit following the git rules in `../CLAUDE.md`. Don't push.
10. Go back to step 3 for the next slice. Don't report or wait in between.
11. When no slice is left, give one report: what works now, what you checked and how, anything not checked or not finished, and every decision you made for the user, those that affect data, access or scope first.
