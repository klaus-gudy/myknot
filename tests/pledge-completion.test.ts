import { readFileSync, readdirSync } from "node:fs";
import { beforeEach, describe, expect, test } from "vitest";
import { updateContributor } from "@/app/actions/contributors";
import { recordPayment, voidPayment } from "@/app/actions/payments";
import { submitPledge } from "@/app/actions/pledges";
import { markCompletingPayments } from "@/lib/pledge-completion";
import { generateLinkCode } from "@/lib/pledges";
import { prisma } from "@/lib/prisma";
import { createEvent, signInAs } from "./helpers";

const PHONE = "0712 000 001";

/** Asha pledged 50,000. The owner is signed in. */
async function setUp() {
  const { event, owner } = await createEvent();
  const asha = await prisma.contributor.create({
    data: { eventId: event.id, name: "Asha", phone: "+255712000001", pledgeAmount: 50_000 },
  });
  await signInAs(owner);
  return { event, owner, asha };
}
let world: Awaited<ReturnType<typeof setUp>>;
beforeEach(async () => void (world = await setUp()));

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}
async function pay(amount: number) {
  const saved = await recordPayment(world.event.slug, world.asha.id, crypto.randomUUID(), undefined, form({ amount: String(amount) }));
  expect(saved).toMatchObject({ status: "saved" });
}
async function voidAmount(amount: number) {
  const { id } = await prisma.payment.findFirstOrThrow({ where: { amount, voidedAt: null } });
  expect(await voidPayment(world.event.slug, id, undefined, form({ reason: "Wrong amount" }))).toEqual({ status: "saved" });
}
const setPledge = (pledge: number) =>
  updateContributor(world.event.slug, world.asha.id, undefined, form({ name: "Asha", phone: PHONE, pledge: String(pledge), reason: "Changed" }));
/** The amounts of the marked payments. There should never be more than one per person. */
const marked = async () =>
  (await prisma.payment.findMany({ where: { completesPledge: true }, orderBy: { amount: "asc" } })).map((p) => p.amount);

describe("the payment that completed a pledge", () => {
  test("is the one that reached it, not those before or after", async () => {
    await pay(20_000);
    expect(await marked()).toEqual([]);
    await pay(30_000);
    expect(await marked()).toEqual([30_000]);
    await pay(5_000);
    expect(await marked()).toEqual([30_000]);
  });

  test("can be a single payment, also one of more than the pledge", async () => {
    await pay(60_000);
    expect(await marked()).toEqual([60_000]);
  });

  test("doesn't exist without a pledge", async () => {
    await setPledge(0);
    await pay(10_000);
    expect(await marked()).toEqual([]);
  });

  test("is unmarked when a payment is voided, and the next one that reaches the pledge is marked", async () => {
    await pay(20_000);
    await pay(30_000);
    await voidAmount(20_000);
    expect(await marked()).toEqual([]);
    await pay(21_000);
    expect(await marked()).toEqual([21_000]);
    await voidAmount(21_000);
    expect(await marked()).toEqual([]);
  });

  test("follows the pledge when it is edited", async () => {
    await pay(20_000);
    await pay(30_000);
    await setPledge(80_000);
    expect(await marked()).toEqual([]);
    await setPledge(15_000);
    expect(await marked()).toEqual([20_000]);
  });

  test("follows the pledge when it is sent again through a link", async () => {
    await pay(20_000);
    const code = generateLinkCode();
    await prisma.pledgeLink.create({ data: { eventId: world.event.id, userId: world.owner.id, code } });
    const send = (amount: string) => submitPledge(code, undefined, form({ name: "Asha", phone: PHONE, amount }));
    expect(await send("20,000")).toEqual({ status: "sent" });
    expect(await marked()).toEqual([20_000]);
    await send("90,000");
    expect(await marked()).toEqual([]);
  });

  test("is one when several payments arrive at once", async () => {
    await Promise.all([10_000, 20_000, 30_000, 40_000].map(pay));
    expect(await marked()).toHaveLength(1);
  });

  test("is found for a whole event, leaving other events alone, and the migration agrees", async () => {
    const other = await createEvent("Other");
    const add = (eventId: string, name: string, amounts: number[]) =>
      prisma.contributor.create({
        data: {
          eventId,
          name,
          pledgeAmount: 50_000,
          payments: {
            create: amounts.map((amount, i) => ({
              eventId,
              amount,
              submissionId: crypto.randomUUID(),
              createdAt: new Date(2026, 0, i + 1),
              voidedAt: amount === 49_000 ? new Date() : null,
            })),
          },
        },
      });
    await add(world.event.id, "Baraka", [25_000, 25_001]);
    await add(world.event.id, "Chuma", [49_000, 1_000]);
    await add(other.event.id, "Elsewhere", [50_002]);
    await markCompletingPayments(prisma, world.event.id);
    expect(await marked()).toEqual([25_001]);

    const folder = readdirSync("prisma/migrations").find((name) => name.endsWith("_payment_completes_pledge"));
    const [, backfill] = readFileSync(`prisma/migrations/${folder}/migration.sql`, "utf8").split(/(?=UPDATE "Payment")/);
    await prisma.payment.updateMany({ data: { completesPledge: false } });
    await prisma.$executeRawUnsafe(backfill);
    expect(await marked()).toEqual([25_001, 50_002]);
  });
});
