import { updateTag } from "next/cache";
import { expect, test, vi } from "vitest";
import { importContributors } from "@/app/actions/contributor-import";
import { createContributor, createGuest, deleteContributor, moveContributor, updateContributor } from "@/app/actions/contributors";
import { recordPayment, voidPayment } from "@/app/actions/payments";
import { submitPledge } from "@/app/actions/pledges";
import { generateLinkCode } from "@/lib/pledges";
import { prisma } from "@/lib/prisma";
import { createEvent, signInAs } from "./helpers";

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

// Lists and totals are kept per event, so a change that forgets this would leave old figures on screen.
test("every change to contributions clears what is kept about that event, and only that event", async () => {
  const { event, owner } = await createEvent();
  await createEvent("Other");
  await signInAs(owner);
  const asha = await prisma.contributor.create({ data: { eventId: event.id, name: "Asha", pledgeAmount: 50_000 } });
  const payment = { eventId: event.id, contributorId: asha.id, amount: 5_000, submissionId: "old" };
  const { id: paymentId } = await prisma.payment.create({ data: payment });
  const code = generateLinkCode();
  await prisma.pledgeLink.create({ data: { eventId: event.id, userId: owner.id, code } });
  const spare = await prisma.contributor.create({ data: { eventId: event.id, name: "Spare" } });

  const person = { name: "Baraka", phone: "0712 000 001", pledge: "1,000" };
  const changes: Record<string, () => Promise<unknown>> = {
    adding: () => createContributor(event.slug, undefined, form(person)),
    addingGuest: () => createGuest(event.slug, undefined, form({ name: "Juma", phone: "0712 000 004" })),
    editing: () => updateContributor(event.slug, asha.id, undefined, form({ ...person, phone: "", reason: "Changed" })),
    moving: () => moveContributor(event.slug, asha.id, owner.id),
    deleting: () => deleteContributor(event.slug, spare.id),
    importing: () => importContributors(event.slug, "Name,Phone\nZawadi,0712000003"),
    recording: () => recordPayment(event.slug, asha.id, "new", undefined, form({ amount: "1,000" })),
    voiding: () => voidPayment(event.slug, paymentId, undefined, form({ reason: "Wrong person" })),
    pledging: () => submitPledge(code, undefined, form({ name: "Neema", phone: "0712 000 002", amount: "1,000" })),
  };
  for (const [what, change] of Object.entries(changes)) {
    vi.mocked(updateTag).mockClear();
    const result = await change();
    expect(JSON.stringify(result) ?? "", what).not.toContain("rror");
    expect(vi.mocked(updateTag).mock.calls, what).toEqual([[`contributions:${event.id}`]]);
  }
});
