# 002: Safety net

- **Status:** done (2026-12-27, approved 2026-12-26)
- **Phase:** 1
- **Created:** 2026-12-26

Status moves `draft` → `approved` → `in progress` → `done`. Only the owner approves.

## Problem

Nothing checks automatically that access rules still hold. A change to permissions, invites or sessions could let the wrong person into an event, and we would only find out by noticing. Phases 2 to 4 add people's money behind these same rules.

Afterwards, one command says whether the access rules still work.

## What exists today

Verified in the code:

- There is no test runner, test script or git hook, and no CI in the repository.
- `lib/permissions.ts` has no imports, so its rules can be tested alone.
- `lib/events.ts`, `lib/invitations.ts` and the actions query Postgres through `lib/prisma.ts`, which connects to `DATABASE_URL`.
- `.env` points `DATABASE_URL` at the development database. A value that is already set wins over `.env`, so a test command can point elsewhere.
- The local database user can create databases, so a second one can live in the same container.
- Node is 24.18, which Vitest 5 supports. `@types/node` is version 20, which Vitest 5 does not accept; it needs 24.
- The bundled Next.js guide says Vitest does not support async server components. Every event page is one.

Who can invite whom, worked out by running the current rules. All three existing events have these same roles.

| Role | Can invite | Can give these roles |
|---|---|---|
| Owner (any role) | yes | all |
| Chairperson | yes | all |
| Secretary | yes | Secretary, Member |
| Treasurer | no | none |
| Committee | no | none |
| Member | no | none |

A Secretary cannot invite someone as Committee, because that role has `contributions.view` and the Secretary does not.

Assumed, to confirm in slice 1:

- Server actions can run in Vitest with only cookies and `revalidatePath` replaced by stand-ins, and with real redirects caught by the test.

## Decisions needed

| # | Question | Recommendation | Why | Answer |
|---|---|---|---|---|
| 1 | What kind of tests? | Vitest, running the real rules and actions against a real Postgres. No browser tests yet | The risk is in the queries, so a fake database would hide it. Browser tests are slower; pages are still checked by hand in each slice | As recommended |
| 2 | Where does the test database live? | A second database, `myknot_test`, in the existing container | Nothing new to start. It never touches development data | As recommended |
| 3 | Should a Secretary be able to invite Committee members? | Keep today's rule: no | Allowing it means letting the Secretary see contributions, or weakening "nobody grants more than they hold". Both go against recorded decisions. The owner or Chairperson can invite them | As recommended |
| 4 | What makes the tests run? | One `npm run check` command, run before commits as `CLAUDE.md` already requires. No git hook | Work is committed one file at a time, so a hook would run everything on every commit. The cost: a commit made without running it is not stopped. CI can come with launch | As recommended |

## Proposed change

Follows the answers above.

- **Data:** no schema change. A test setup creates `myknot_test`, applies the migrations and empties the tables between tests.
- **Permissions:** no change. Tests describe the rules as they are.
- **Screens:** none.
- **Tooling:** add `vitest`, move `@types/node` to 24, and add `npm test` and `npm run check` (types, lint, tests).

## Risks

- **Wiping the development database.** This is the serious one, because tests empty tables. The setup must refuse to run unless the database name ends in `_test`, and check that before connecting.
- **Tests that pass without checking anything.** For each main rule, break it on purpose once and see the test fail.
- **Stand-ins hiding a real fault.** Replace only cookies and `revalidatePath`. Sessions, tokens and queries stay real.
- **Tests disturbing each other.** They share a database, so test files run one at a time.
- **Finding a real bug.** Record it in the build notes. Fix it here if it is small; otherwise ask.

## Out of scope

Browser tests, component tests, CI, coverage targets, and tests for contributors, which come with ticket 001.

## Acceptance checks

Tooling:
- [x] `npm test` passes from a fresh checkout with the database container running
- [x] The setup refuses a database whose name does not end in `_test`
- [x] Row counts in the development database are the same before and after a run
- [x] `npm run check` fails when types, lint or a test fails

Access:
- [x] `can` and `canAssignRole` match the table above for every default role and the owner
- [x] A non-member, a suspended member and a member who left cannot load an event
- [x] A Treasurer, a Committee member and a Member cannot create or revoke an invite by calling the action directly
- [x] A Secretary cannot create an invite for a Chairperson
- [x] An inviter cannot use a role, or revoke an invite, from another event

Invites and sessions:
- [x] An invite that is expired, revoked, declined or already used cannot be accepted
- [x] An account with a different phone cannot accept or decline an invite
- [x] Accepting gives the invited role and creates only one membership
- [x] Inviting the same number again makes the older link stop working
- [x] Login works with the right password and fails the same way for a wrong password and an unknown number
- [x] An expired session does not count as signed in

Proof:
- [x] Breaking the membership, permission and phone checks, one at a time, makes a test fail each time

## Slices

These have no screens. Each one leaves a command that catches more than before.

### Slice 1: Test command and safe database

- **Result:** `npm test` runs safely and covers the role rules and event membership.
- **Touches:** `package.json`, a Vitest config, a `tests/` folder with the setup and helpers, `CLAUDE.md`
- **Checks:** all of Tooling, and the first two of Access
- **Status:** done (2026-12-27)

### Slice 2: Invitation permissions

- **Result:** actions are proven to refuse people who lack permission.
- **Touches:** `tests/`
- **Checks:** the last three of Access
- **Status:** done (2026-12-27)

### Slice 3: Accepting invites, login and sessions

- **Result:** nobody joins or signs in who shouldn't.
- **Touches:** `tests/`
- **Checks:** all of Invites and sessions, and Proof
- **Status:** done (2026-12-27)

## Build notes

Slice 1:

- The assumption holds: server actions run in Vitest with only cookies and `revalidatePath` replaced. Checked with a temporary test of `createInvitation` and `getEventContext`; slice 2 can use the same approach.
- `npm run check` also runs `next typegen` first. Without it, type checking fails on a fresh checkout because `PageProps` is generated.
- `TEST_DATABASE_URL` can point tests at another server. The same `_test` guard applies.
- Removing the status, user and role checks one at a time each made a test fail. The Proof check stays open until the invite checks are covered too.
- Vite prints a notice about a future config loader. It is harmless today.
- `npm audit` reports 4 high severity problems, all through the `prisma` command-line package. The offered fix is the major upgrade to Prisma 8, which is outside this ticket.

Slice 2:

- `signInAs` and `signOut` in `tests/helpers.ts` run actions as a chosen user with a real session. The stand-ins are in `tests/setup/next.ts`.
- Six rules in `app/actions/invitations.ts` were broken one at a time: membership, permission, role limit, role's event, invite's event, and the whole check on revoke. Each made a test fail.
- No bugs found, and no application code changed.

Slice 3:

- **Bug found and fixed.** If an invite was revoked at the moment it was accepted, no access was given, but the person was sent to an event they could not open, and it was saved as their active event. They now go to the invite page, which says what happened. The change is in `acceptInvitation`.
- The first version of these tests missed the one-time claim on an invite. A test that holds a revoke open while accepting now covers it.
- Rules broken one at a time, each caught: membership, permission, phone, invite state, expiry, one-time claim, replacing older links, session expiry, password, and ending the session on logout.
- Login (wrong and right password), logout and joining by invite were also checked in the browser.

Closing review (2026-12-27):

- Every acceptance check was verified again from a fresh clone, with the test database deleted first.
- Every database call in `app/` and `lib/` was read. Event data is limited to one event, or to the signed-in user's own memberships and invites. Every action checks the access it needs.
- The one application change, in `acceptInvitation`, was not planned in the slices. It is the bug fix described under slice 3.
- Left over: the home page redirect for people who leave an event. It is under "Unscheduled" in the roadmap.
