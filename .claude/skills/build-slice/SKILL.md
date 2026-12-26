---
name: build-slice
description: Build one slice of an approved myknot ticket, check it in the running app and commit it. Use when the user asks to build, implement or continue a ticket or slice.
argument-hint: "[ticket number] [slice number]"
---

# Build one slice

Target: $ARGUMENTS. With no slice given, take the first one that is not done.

1. Read the ticket. If its status is not `approved` or `in progress`, stop and say what still needs an answer.
2. Run `git status`. Leave changes you didn't make alone, and keep them out of your commits.
3. Set the ticket and slice to `in progress`.
4. Read the matching guide in `node_modules/next/dist/docs/` before using a Next.js API you haven't confirmed for this version.
5. Build only this slice. Work from the data outwards: schema, `lib/`, action, screen. Put anything else you notice in the ticket's build notes.
6. If the plan turns out to be wrong in a way that changes data, access or scope, stop and ask. Handle smaller surprises and note them.
7. Check it:
   - `npx tsc --noEmit`, `npm run lint`, and `npm test` if that script exists.
   - Try the slice in the browser at http://localhost:4100, including one failure and one "not allowed" case. Check new screens at phone width (375px) too.
   - Use throwaway test records and delete only those afterwards.
8. Tick only the acceptance checks you saw pass. Mark the slice `done` when all its checks pass.
9. Commit following the git rules in `../CLAUDE.md`. Don't push.
10. Report what works now, what you checked and how, anything not checked, and the next slice. Stop there; don't start the next one unless asked.
