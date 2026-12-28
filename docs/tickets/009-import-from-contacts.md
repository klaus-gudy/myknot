# 009: Choose contributors from the phone's contacts

- **Status:** in progress (approved 2026-12-28)
- **Phase:** 4f
- **Created:** 2026-12-28

Status moves `draft` → `approved` → `in progress` → `done`. Only the owner approves.

## Problem

Collectors keep their people in their phone's contacts, not in a spreadsheet. On a phone, "Import a list" asks them to paste rows or choose a CSV file, so they end up typing each name and number again. Afterwards they pick their people from their contacts and add them together.

## What exists today

Checked in the code on 2026-12-28:

- "Add" on Contributors offers "Add one person" and "Import a list" (`components/contributors/add-contributors-menu.tsx`). The import window is `import-steps.tsx`: give a list, see a preview, add.
- The browser sends the list as text. `previewImport` and `importContributors` in `app/actions/contributor-import.ts` each read it again on the server, so nothing in the browser is trusted.
- `lib/contributor-import.ts` reads tab-separated text with titles, corrects phone numbers, and skips anyone whose phone is already in the event. A phone and a pledge may be empty. The limit is 500 people at a time.
- When someone pledges through a link and their phone is already in the event, their pledge is updated. So a person imported without a pledge can fill it in themselves.

Checked in browser documentation on 2026-12-28, not on a phone:

- **Android, Chrome:** a website can open the phone's own contact picker (Contact Picker API, since Chrome 80). The person ticks contacts, and the website gets only those, never the whole address book.
- **iPhone:** not possible from a website. Safari has it only behind a hidden test setting. Firefox and computers don't have it either.
- It works only over HTTPS, or on `localhost`. Opening the app on a phone through this Mac's network address won't show it.

Assumed, not confirmed:

- Recent iPhones (iOS 16 and later) can export a list of contacts as one contacts file (`.vcf`): Contacts, Lists, hold a list, Export, Save to Files. This comes from guides, not from Apple. Exporting a few chosen contacts means putting them in a list first.
- "Instead" means that on a phone contacts come first. Pasting and CSV files stay available, for those who have a list.

## Decisions needed

| # | Question | Recommendation | Why | Answer |
|---|---|---|---|---|
| 1 | What do iPhone users get? | "Choose a file" also accepts a contacts file (`.vcf`), with a short explanation of how to make one | There is no picker for websites on iPhone. It is more steps, but better than typing. The alternative is Android only | As recommended |
| 2 | Contacts have no pledge. What then? | Add people without one. Each is filled in later with "Edit", or by the person through "My link" | Choosing stays quick. The alternative is an amount box beside each person in the preview, which is slow on a phone with many people | As recommended |
| 3 | A contact has several numbers. Which one? | The first valid one. The preview shows it before anything is saved | Asking for each contact is slow. A wrong one can be corrected with "Edit" | As recommended |

## Proposed change

- **Data:** none. No new tables, columns or packages.
- **Permissions:** none new. Whoever may import a list today may import contacts: the owner, Chairperson, Treasurer and Committee. Secretary and Member may not. Someone given "Collect contributions" as an extra may too. Existing events work the same, because no role changes.
- **Whose people:** as with a list, they become the importer's own people if they collect, otherwise not assigned.
- **Screens:**
  - The "Add" menu gets "Choose from contacts" on phones that have the picker. Others don't see it.
  - Choosing opens the phone's picker, then the same preview as a list: who will be added, who is skipped and why. Nothing is saved before "Add".
  - Closing the picker without choosing changes nothing. If the phone refuses, the window says so and offers pasting.
  - A contact without a name needs fixing and is left out. One without a phone can be added, like today.
- **How:** the browser turns the chosen contacts into the same text a pasted list is, and sends it through the same two actions. The checks on the server stay the only ones that count.

## Risks

- **Contacts are other people's private data.** Ask the phone only for name and number, never email, address or photo. Keep nothing until "Add" is pressed; the preview sends the chosen names and numbers to our server but doesn't store or log them. A contacts file is read in the browser, and only names and numbers are sent.
- **It can't be used by real people before the app is online with HTTPS (phase 7).** Until then it can be tried on an Android phone connected to this Mac by cable, where the phone opens `localhost`.
- **Names can hold commas, tabs, quotes or line breaks** and would break the list into wrong columns. They are quoted, and tests cover it.
- **Contacts are often saved as "Mama Asha" or "Fundi Juma".** That name is what the committee sees. The preview shows it, and "Edit" corrects it.
- Browsers inside other apps, such as WhatsApp's, may not have the picker. The menu checks for it instead of guessing from the phone's type.

## Out of scope

- Reading the whole address book, or keeping contacts in sync.
- Sending people a message after adding them.
- A native app, which is the only way to have a real picker on iPhone.

## Acceptance checks

- [ ] On an Android phone with Chrome, choosing three contacts shows them in the preview, and "Add" adds them as the member's own people
- [x] Someone whose number is already in the event is skipped and unchanged, however the number is written in the contact
- [x] Closing the picker, or closing the preview, saves nothing
- [x] Only names and numbers are asked for and sent
- [x] A name with a comma, tab, quote or line break stays one person
- [x] A contact with several numbers uses the first valid one
- [x] Without the picker, "Choose from contacts" is not in the menu and importing a list still works
- [ ] A contacts file exported from an iPhone shows its people in the preview
- [x] A Secretary or Member cannot import contacts, also not by calling the action directly

## Slices

Each slice can be used or tested on its own.

### Slice 1: Choose from contacts on Android

- **Result:** people are picked from the phone's contacts and added after the preview.
- **Touches:** the "Add" menu, `import-steps.tsx`, a small new file in `lib/` that turns contacts into a list, tests.
- **Checks:** all but the contacts file.
- **Status:** in progress

### Slice 2: A contacts file, for iPhone

- **Result:** "Choose a file" accepts a `.vcf` file, with one person or many.
- **Touches:** `import-steps.tsx`, reading the file in the same new file in `lib/`, tests with files from an iPhone and from Android.
- **Checks:** the contacts file, and names with special letters.
- **Status:** in progress

## Build notes

- 2026-12-28, slice 1: built and tested, but **not yet tried on a real Android phone**; there was none to use. In the browser a stand-in took the place of the phone's picker. The slice is done when the first check passes on a phone.
- All numbers of a contact travel in one cell, split by "|", and the server takes the first valid one. The rules for phone numbers stay on the server, so the browser doesn't download them. A pasted list with "|" between numbers now works the same way.
- To try it: connect the phone by cable with USB debugging on, open `chrome://inspect` in Chrome on the Mac, forward port 4100 to `localhost:4100`, and open `http://localhost:4100` on the phone.
- 2026-12-28, slice 2: built and tested with made-up files in the formats of iPhones (version 3), older Android phones (2.1) and version 4. **Not yet tried with a file from a real iPhone**, and the steps shown on screen for making one come from guides. The slice is done when the contacts file check passes with a real one.
- The file is read in the browser, up to 50 MB because it can hold photos. Only names and numbers are sent.
