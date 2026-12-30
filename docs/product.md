# Product

> Drafted from the code on 2026-12-26. Lines marked **(assumed)** have not been confirmed by the owner.

## What it is

myknot helps a committee plan an event together in one place. The first use is weddings in Tanzania **(assumed)**, from the example event name and the default phone country.

## Who uses it

| Person | What they need |
|---|---|
| Owner | Create the event, bring in the committee, keep control |
| Chairperson | Manage members and roles, and collect from their own people |
| Secretary | Invite and manage members, organize tasks |
| Treasurer | See everyone's people and payments, record payments for all of them, and manage the budget |
| Committee | Handle tasks, and collect from their own people |
| Member | See the event |

The owner is a fact about the event, not a role. The rest are default roles.

Only the owner sees everything. The Treasurer starts with everyone's people and payments, and every other role with its own data. Seeing or changing more is a permission that is added, separately for the dashboard, guests, contributors, payments, the budget, imports, members and invitations.

## Terms

Use these words in the interface, the code and the tickets.

| Term | Meaning |
|---|---|
| Event | The thing being planned. All data belongs to one event |
| Member | A user who has joined an event, with one or more roles in it |
| Permission | Something a member may do. Comes from any of their roles, or is given to one person as an extra. Shown in plain words, such as "Invite members"; the code calls it `invite_members`. Never call these "powers" |
| Contributor | A person who has pledged or paid. Needs no account |
| Guest | A person who hasn't pledged or paid yet. Becomes a contributor when they do. Called "lead" until 2026-12-29, also in older tickets and decisions |
| Collector | The member whose person someone is: whoever added them, or was given them |
| Import | A list of people added at once. Kept as who, when and how many |
| Pledge link | A member's own link, where their people pledge without an account. A pledge counts at once |
| Goal | What the event wants to raise from contributors in all. Not the budget, which is what it will cost |
| Pledge | The amount a contributor has promised |
| Payment | Money actually received from a contributor |
| Void | Mark a wrong payment as not counting. It stays visible |
| Balance | Pledge minus payments that are not voided |
| Budget item | Something the event has to pay for, with a planned amount |
| Spending | Money paid for a budget item. In the code: expense |
| Money in hand | Collected minus spent |
| Message template | What a message says, in English and Swahili. An event can change the ones that come with myknot, or add its own. On screen just "message" |
| Variable | A word in double curly brackets in a template, such as `{{guest}}`, that becomes each person's own value |
| Automatic message | A message that goes out by itself when something happens, or some days before or after a date. In the code: rule |
| Wedding details | The couple, dates, place, goal and how to pay, for use in messages |

## Out of scope for now (assumed)

- Moving money. myknot records payments; it does not collect them.
- Who comes to the event: seating and RSVPs. "Guests" here are people still to be asked for a pledge.
- Vendor marketplace.
- Native mobile apps.
