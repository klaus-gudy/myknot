import { describe, expect, test } from "vitest";
import { deleteContributor } from "@/app/actions/contributors";
import { recordPayment, voidPayment } from "@/app/actions/payments";
import { balanceOf, getContributorWithPayments, pledgeStatus } from "@/lib/payments";
import { prisma } from "@/lib/prisma";
import { addMember, createEvent, redirectOf, signInAs, signOut } from "./helpers";

type Values = { amount?: string };
type Target = { event: { slug: string }; asha: { id: string } };

const GOOD = { amount: "20,000" };

/** Calls the action the way a request would. Each call is a new form unless given a submission id. */
function pay({ event, asha }: Target, values: Values = {}, submissionId: string = crypto.randomUUID()) {
  const form = new FormData();
  for (const [key, value] of Object.entries({ ...GOOD, ...values })) form.set(key, value);
  return recordPayment(event.slug, asha.id, submissionId, undefined, form);
}

/** An event with one contributor, Asha, who pledged 50,000. */
async function eventWithAsha(name?: string) {
  const { event, owner } = await createEvent(name);
  const asha = await prisma.contributor.create({
    data: { eventId: event.id, name: "Asha Juma", pledgeAmount: 50_000 },
  });
  return { event, owner, asha };
}

/** An event where Asha has paid 20,000 of her 50,000. */
async function eventWithPayment(name?: string) {
  const world = await eventWithAsha(name);
  const payment = await prisma.payment.create({
    data: {
      eventId: world.event.id,
      contributorId: world.asha.id,
      amount: 20_000,
      submissionId: "original",
      recordedById: world.owner.id,
    },
  });
  return { ...world, payment };
}

function voidIt(event: { slug: string }, paymentId: string, reason = "Wrong amount") {
  const form = new FormData();
  form.set("reason", reason);
  return voidPayment(event.slug, paymentId, undefined, form);
}

const NOT_FOUND = expect.stringContaining("no longer on the list");

describe("recording a payment", () => {
  test("a Treasurer can, and the paid amount and balance follow", async () => {
    const world = await eventWithAsha();
    const treasurer = await addMember(world.event, "Treasurer");
    await signInAs(treasurer);

    expect(await pay(world)).toEqual({ status: "saved" });
    expect(await pay(world, { amount: "5000" })).toEqual({
      status: "saved",
    });

    expect(await getContributorWithPayments(world.event.id, "everyone", world.asha.id)).toMatchObject({
      contributor: { name: "Asha Juma", pledgeAmount: 50_000 },
      paid: 25_000,
      owed: 25_000,
      extra: 0,
      payments: [
        { amount: 5_000 },
        { amount: 20_000, recordedBy: { name: treasurer.name } },
      ],
    });
  });

  test("the time is saved by itself, and nothing else that is sent", async () => {
    const world = await eventWithAsha();
    await signInAs(world.owner);
    const before = Date.now();
    const form = new FormData();
    for (const [key, value] of Object.entries({ amount: "20,000", createdAt: "2020-01-01", recordedById: "x" })) form.set(key, value);
    expect(await recordPayment(world.event.slug, world.asha.id, "form", undefined, form)).toEqual({ status: "saved" });
    const { createdAt, recordedById } = await prisma.payment.findFirstOrThrow();
    expect(createdAt.getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(recordedById).toBe(world.owner.id);
  });

  test.each([
    "",
    "0",
    "-5",
    "50.5",
    "lots",
    "9,999,999,999",
  ])("a bad amount is refused and what was typed is kept: %j", async (amount) => {
    const world = await eventWithAsha();
    await signInAs(world.owner);
    expect(await pay(world, { amount })).toEqual({ status: "error", amount, amountError: expect.any(String) });
    expect(await prisma.payment.count()).toBe(0);
  });

  test("the database refuses an amount below 1, whatever the code does", async () => {
    const { event, asha } = await eventWithAsha();
    const zero = { eventId: event.id, contributorId: asha.id, amount: 0, submissionId: "x" };
    await expect(prisma.payment.create({ data: zero })).rejects.toThrow();
  });
});

describe("sending the same form twice", () => {
  test("records one payment, also when both arrive at once", async () => {
    const world = await eventWithAsha();
    await signInAs(world.owner);

    expect(await Promise.all([pay(world, {}, "form-1"), pay(world, {}, "form-1")])).toEqual([
      { status: "saved" },
      { status: "saved" },
    ]);
    expect(await pay(world, {}, "form-1")).toEqual({ status: "saved" });
    expect(await prisma.payment.count()).toBe(1);
  });

  test("with something changed is not reported as saved", async () => {
    const world = await eventWithAsha();
    await signInAs(world.owner);
    await pay(world, {}, "form-1");

    expect(await pay(world, { amount: "30,000" }, "form-1")).toMatchObject({
      status: "error",
      formError: expect.stringContaining("already recorded TZS 20,000 on "),
      amount: "30,000",
    });
    expect(await prisma.payment.findMany()).toMatchObject([{ amount: 20_000 }]);
  });

  test("two separate forms with the same details are two payments", async () => {
    const world = await eventWithAsha();
    await signInAs(world.owner);
    await pay(world);
    await pay(world);
    expect(await prisma.payment.count()).toBe(2);
  });
});

describe("who can record and see payments", () => {
  test.each(["Committee", "Secretary", "Member"])("a %s cannot record", async (roleName) => {
    const world = await eventWithAsha();
    await signInAs(await addMember(world.event, roleName));
    await expect(pay(world)).rejects.toThrow("Not allowed");
    expect(await prisma.payment.count()).toBe(0);
  });

  test("a suspended Treasurer and a visitor cannot record", async () => {
    const world = await eventWithAsha();
    await signInAs(await addMember(world.event, "Treasurer", "SUSPENDED"));
    await expect(pay(world)).rejects.toThrow("Not a member");
    signOut();
    expect(await redirectOf(pay(world))).toBe("/login");
    expect(await prisma.payment.count()).toBe(0);
  });

  test("another event's owner can neither record nor see, through either event", async () => {
    const world = await eventWithAsha("First");
    const other = await createEvent("Second");
    await signInAs(other.owner);

    await expect(pay(world)).rejects.toThrow("Not a member");
    // Allowed in their own event, but Asha belongs to another one.
    expect(await pay({ ...world, event: other.event })).toMatchObject({ formError: NOT_FOUND });
    expect(await prisma.payment.count()).toBe(0);
    expect(await getContributorWithPayments(other.event.id, "everyone", world.asha.id)).toBeNull();
  });

  test("a query object sent in place of an id is refused", async () => {
    const world = await eventWithAsha();
    await signInAs(world.owner);
    const any = { not: "" } as unknown as string;
    await expect(pay({ ...world, asha: { id: any } })).rejects.toThrow("Invalid contributor id");
    await expect(pay(world, {}, any)).rejects.toThrow("Invalid submission id");
  });
});

describe("deleting a contributor", () => {
  test("is refused with a reason once they have a payment, even a voided one", async () => {
    const world = await eventWithAsha();
    await signInAs(world.owner);
    await pay(world);
    const refused = { error: expect.stringContaining("payments recorded") };

    expect(await deleteContributor(world.event.slug, world.asha.id)).toEqual(refused);
    await prisma.payment.updateMany({ data: { voidedAt: new Date() } });
    expect(await deleteContributor(world.event.slug, world.asha.id)).toEqual(refused);
    expect(await prisma.contributor.count()).toBe(1);
    expect(await prisma.payment.count()).toBe(1);
  });

  test("while a payment is being saved never loses the payment", async () => {
    const world = await eventWithAsha();
    await signInAs(world.owner);
    const [paid, refused] = await Promise.all([pay(world), deleteContributor(world.event.slug, world.asha.id)]);

    if (paid?.status === "saved") expect(refused).toHaveProperty("error");
    else expect(paid).toMatchObject({ formError: NOT_FOUND });
    const saved = paid?.status === "saved" ? 1 : 0;
    expect([await prisma.payment.count(), await prisma.contributor.count()]).toEqual([saved, saved]);
  });

  test("paying someone already deleted says so", async () => {
    const world = await eventWithAsha();
    await signInAs(world.owner);
    expect(await deleteContributor(world.event.slug, world.asha.id)).toBeUndefined();
    expect(await pay(world)).toMatchObject({ status: "error", formError: NOT_FOUND });
  });

  test("deleting the whole event still works", async () => {
    const world = await eventWithAsha();
    await signInAs(world.owner);
    await pay(world);
    await prisma.event.delete({ where: { id: world.event.id } });
    expect(await prisma.payment.count()).toBe(0);
  });
});

test("a balance is never negative, and anything beyond the pledge is extra", () => {
  expect(balanceOf(50_000, 20_000)).toEqual({ owed: 30_000, extra: 0 });
  expect(balanceOf(50_000, 50_000)).toEqual({ owed: 0, extra: 0 });
  expect(balanceOf(50_000, 60_000)).toEqual({ owed: 0, extra: 10_000 });
  expect(balanceOf(0, 5_000)).toEqual({ owed: 0, extra: 5_000 });
});

test.each([
  [50_000, 0, "Not paid"],
  [50_000, 1, "Partial"],
  [50_000, 49_999, "Partial"],
  [50_000, 50_000, "Paid"],
  [50_000, 60_000, "Paid"],
  [0, 5_000, "Paid"],
  [0, 0, "No pledge"],
])("a pledge of %i with %i paid is %j", (pledged, paid, status) => {
  expect(pledgeStatus(pledged, paid)).toBe(status);
});

test("a voided payment is left out of the paid amount", async () => {
  const world = await eventWithAsha();
  await signInAs(world.owner);
  await pay(world);
  await prisma.payment.updateMany({ data: { voidedAt: new Date() } });
  expect(await getContributorWithPayments(world.event.id, "everyone", world.asha.id)).toMatchObject({ paid: 0, owed: 50_000 });
});

describe("voiding a payment", () => {
  test("a Treasurer can, and it stays listed with who and why while the balance goes back up", async () => {
    const { event, asha, payment } = await eventWithPayment();
    const treasurer = await addMember(event, "Treasurer");
    await signInAs(treasurer);

    expect(await voidIt(event, payment.id, "  Typed twice ")).toEqual({ status: "saved" });
    expect(await getContributorWithPayments(event.id, "everyone", asha.id)).toMatchObject({
      paid: 0,
      owed: 50_000,
      payments: [{ id: payment.id, amount: 20_000, voidReason: "Typed twice", voidedBy: { name: treasurer.name } }],
    });
    // Nothing else about the payment changes.
    const after = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
    expect({ ...after, voidedAt: null, voidedById: null, voidReason: null }).toEqual(payment);
  });

  test("leaves other payments counting", async () => {
    const world = await eventWithPayment();
    await signInAs(world.owner);
    await pay(world, { amount: "5,000" });
    await voidIt(world.event, world.payment.id);
    expect(await getContributorWithPayments(world.event.id, "everyone", world.asha.id)).toMatchObject({ paid: 5_000, owed: 45_000 });
  });

  test.each(["", "  ", "no", "x".repeat(201)])("needs a real reason, not %j", async (reason) => {
    const { event, owner, payment } = await eventWithPayment();
    await signInAs(owner);
    expect(await voidIt(event, payment.id, reason)).toEqual({
      status: "error",
      reason: reason.trim(),
      reasonError: expect.stringContaining("Enter a reason"),
    });
    expect(await prisma.payment.findUnique({ where: { id: payment.id } })).toEqual(payment);
  });

  test("happens once: a later try keeps the first name and reason", async () => {
    const { event, owner, payment } = await eventWithPayment();
    await signInAs(owner);
    await voidIt(event, payment.id, "First reason");
    const first = await prisma.payment.findUnique({ where: { id: payment.id } });

    await signInAs(await addMember(event, "Treasurer"));
    expect(await voidIt(event, payment.id, "Second reason")).toMatchObject({
      status: "error",
      reason: "Second reason",
      formError: expect.stringContaining("already voided"),
    });
    expect(await prisma.payment.findUnique({ where: { id: payment.id } })).toEqual(first);
  });

  test("two people at once: exactly one succeeds, and their reason is kept", async () => {
    const { event, owner, payment } = await eventWithPayment();
    await signInAs(owner);
    const reasons = ["Reason A", "Reason B"];
    const results = await Promise.all(reasons.map((reason) => voidIt(event, payment.id, reason)));

    expect(results.map((r) => r?.status).sort()).toEqual(["error", "saved"]);
    const winner = reasons[results.findIndex((r) => r?.status === "saved")];
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).voidReason).toBe(winner);
  });

  test.each(["Committee", "Secretary", "Member"])("a %s cannot", async (roleName) => {
    const { event, payment } = await eventWithPayment();
    await signInAs(await addMember(event, roleName));
    await expect(voidIt(event, payment.id)).rejects.toThrow("Not allowed");
    expect(await prisma.payment.findUnique({ where: { id: payment.id } })).toEqual(payment);
  });

  test("the owner of another event cannot, through either event, nor can a visitor", async () => {
    const { event, payment } = await eventWithPayment("First");
    const other = await createEvent("Second");
    await signInAs(other.owner);
    await expect(voidIt(event, payment.id)).rejects.toThrow("Not a member");
    expect(await voidIt(other.event, payment.id)).toMatchObject({ formError: expect.stringContaining("not be found") });

    signOut();
    expect(await redirectOf(voidIt(event, payment.id))).toBe("/login");
    expect(await prisma.payment.findUnique({ where: { id: payment.id } })).toEqual(payment);
  });

  test("a query object sent in place of an id is refused", async () => {
    const { event, owner, payment } = await eventWithPayment();
    await signInAs(owner);
    await expect(voidIt(event, { not: "" } as unknown as string)).rejects.toThrow("Invalid payment id");
    expect(await prisma.payment.findUnique({ where: { id: payment.id } })).toEqual(payment);
  });

  test("sending the original form again after voiding is not reported as saved", async () => {
    const world = await eventWithAsha();
    await signInAs(world.owner);
    await pay(world, {}, "form-1");
    const { id } = await prisma.payment.findFirstOrThrow();
    await voidIt(world.event, id);
    expect(await pay(world, {}, "form-1")).toMatchObject({ formError: expect.stringContaining("already recorded") });
  });
});
