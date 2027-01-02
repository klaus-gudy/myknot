# 024: Safe login

- **Status:** done (no owner review)
- **Phase:** Refinement, R41
- **Created:** 2027-01-02

## Problem

Anyone can sign up with someone else's number. Whoever forgets their password is locked out for good. And a program can try passwords, or fill in a pledge link, as fast as it likes: only a pledge link has a limit, and it is shared by everyone who uses it.

## What exists today

- `signup` and `login` in `app/actions/auth.ts`, by phone number and password. Sessions are kept in the database.
- `User.phoneVerifiedAt`, set when an invite is accepted, as its link went to that number.
- An SMS provider that pretends until `.env` names a real one.
- 60 pledges an hour for each pledge link (`MAX_PER_HOUR`).

## Decisions needed

| # | Question | Recommendation | Why | Answer |
|---|---|---|---|---|
| 1 | When is a code needed? | To sign up, and to choose a new password. Logging in stays a password | A code for every login costs an SMS each time, and fails when the network does | As recommended (chosen by Claude) |
| 2 | Does someone with an invite need one too? | No | The invite went to their number, which proves the same | As recommended (chosen by Claude) |
| 3 | What happens without a working SMS account? | While developing, the code is shown on the page. A real server sends it or refuses | The pages can be used today, and a real server never lets anyone in unchecked | As recommended (chosen by Claude) |
| 4 | Foreign numbers? | They join by invite only | The SMS provider reaches Tanzanian numbers only | As recommended (chosen by Claude) |
| 5 | Does a new password end other logins? | Yes, all of them | Someone else may know the old one | As recommended (chosen by Claude) |
| 6 | Where are attempts counted? | In the database | It works for several servers and after a restart, without another service | As recommended (chosen by Claude) |

The limits (chosen by Claude), in `lib/auth/limits.ts`:

| What | Limit |
|---|---|
| Wrong passwords for one number | 10 in 15 minutes |
| Wrong passwords from one internet address | 100 in 15 minutes: many phones share one |
| Codes to one number | 1 a minute, 5 a day |
| Codes asked for from one internet address | 20 an hour |
| Codes in all, as each costs an SMS | 200 an hour |
| Tries for one code | 5, within 10 minutes |
| Pledges from one internet address | 30 an hour: a family may share one |

## Proposed change

- **Data:** `LoginCode` and `Attempt`. Neither belongs to an event, like `User` and `Session`. Codes are stored hashed like passwords, and internet addresses only as a hash. Both are deleted after a day.
- **Permissions:** none. All of this is before logging in.
- **Screens:** a second step when signing up, `/forgot` with a link from the login page, and messages that say how long to wait.

## Risks

- **Finding out who has an account.** `/forgot` and login answer the same, and take as long, for any number. Signing up still says when a number has an account, as it did.
- **Locking someone out** by trying wrong passwords for their number. It ends after 15 minutes, and a new password works at once.
- **Running up SMS costs.** The limits above, and codes go to Tanzanian numbers only.
- **A made-up internet address.** Only the last one in `X-Forwarded-For` counts, which the nearest server adds. The server in front of myknot has to set it: see Launch.

## Out of scope

- Logging in with a code instead of a password.
- A picture puzzle against programs. The hidden field and the limits come first.
- Changing one's number.

## Acceptance checks

- [x] Signing up takes the code sent to the number, and an invited person needs none
- [x] A forgotten password is replaced with a code, and every other login ends
- [x] A wrong, old, used or tried-too-often code doesn't work, and neither does one for another number or purpose
- [x] `/forgot` and login answer the same for a number without an account
- [x] Each limit above holds, also for attempts at the same moment
- [x] A real server without an SMS account sends and shows no code

## Slices

### Slice 1: all of it

- **Status:** done

## Build notes

- On `/forgot` the SMS is sent after the page has answered, so the time it takes tells nothing either. If it then fails, nobody is told; they can ask for another code.
- The right password takes its attempt back, so people who share an internet connection don't use up the limit by logging in.
- With too many tries the right password is refused too, until the 15 minutes are over or a new password is chosen.
- No real SMS with a code was sent: there is no SMS account yet. Until then a real server lets people join by invite only.
