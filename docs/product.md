# Product

> Drafted from the code on 2026-12-26. Lines marked **(assumed)** have not been confirmed by the owner.

## What it is

myknot helps a committee plan an event together in one place. The first use is weddings in Tanzania **(assumed)**, from the example event name and the default phone country.

## Who uses it

| Person | What they need |
|---|---|
| Owner | Create the event, bring in the committee, keep control |
| Chairperson | See and manage everything |
| Secretary | Invite and manage members, organize tasks |
| Treasurer | Record contributions from everyone and manage the budget |
| Committee | Handle tasks, and collect from their own people |
| Member | See the event |

The owner is a fact about the event, not a role. The rest are default roles.

## Terms

Use these words in the interface, the code and the tickets.

| Term | Meaning |
|---|---|
| Event | The thing being planned. All data belongs to one event |
| Member | A user who has joined an event, with one or more roles in it |
| Permission | Something a member may do. Comes from any of their roles, or is given to one person as an extra. Shown in plain words, such as "Invite members"; the code calls it `invite_members`. Never call these "powers" |
| Contributor | A person who has pledged or paid. Needs no account |
| Lead | A person who hasn't pledged or paid yet. Becomes a contributor when they do |
| Collector | A member who collects from their own people, and sees only those |
| Pledge link | A member's own link, where their people pledge without an account. A pledge counts at once |
| Pledge | The amount a contributor has promised |
| Payment | Money actually received from a contributor |
| Void | Mark a wrong payment as not counting. It stays visible |
| Balance | Pledge minus payments that are not voided |

## Out of scope for now (assumed)

- Moving money. myknot records payments; it does not collect them.
- Guest lists, seating and RSVPs.
- Vendor marketplace.
- Native mobile apps.
