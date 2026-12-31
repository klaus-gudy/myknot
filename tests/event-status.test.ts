import { beforeEach, describe, expect, test } from "vitest";
import { createBudgetItem } from "@/app/actions/budget";
import { createContributor, deleteContributor } from "@/app/actions/contributors";
import { saveDetails } from "@/app/actions/details";
import { createInvitation } from "@/app/actions/invitations";
import { recordPayment } from "@/app/actions/payments";
import { submitPledge } from "@/app/actions/pledges";
import { createRole } from "@/app/actions/roles";
import { visibleNav } from "@/components/event/nav";
import { daysUntil, formatDay } from "@/lib/dates";
import { getEventForMember } from "@/lib/events";
import { STATUSES } from "@/lib/event-status";
import type { EventStatus } from "@/lib/generated/prisma/client";
import { queueDated } from "@/lib/messages/occasions";
import { pretendProvider } from "@/lib/messages/provider";
import { queueFollowUps } from "@/lib/messages/queue";
import { sendNext } from "@/lib/messages/sender";
import { PERSON, missingDetails, valueReader } from "@/lib/messages/values";
import { findLink, findWorkingLink } from "@/lib/pledges";
import { prisma } from "@/lib/prisma";
import { addMember, createEvent, signInAs } from "./helpers";

const LINK = "abcdefgh12345678";
const NOON = new Date("2030-06-05T09:00:00Z");
const form = (values: Record<string, string | string[]>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) for (const one of [value].flat()) data.append(name, one);
  return data;
};

let event: Awaited<ReturnType<typeof createEvent>>["event"];
let owner: Awaited<ReturnType<typeof createEvent>>["owner"];
let asha: { id: string };
beforeEach(async () => {
  ({ event, owner } = await createEvent());
  await prisma.event.update({ where: { id: event.id }, data: { smsLimit: 100, followUps: true } });
  await prisma.pledgeLink.create({ data: { eventId: event.id, userId: owner.id, code: LINK } });
  asha = await prisma.contributor.create({
    data: { eventId: event.id, name: "Asha", phone: "+255712000001", pledgeAmount: 50_000, collectorId: owner.id },
  });
  await signInAs(owner);
});

const be = (status: EventStatus) => prisma.event.update({ where: { id: event.id }, data: { status } });
const pledge = (phone = "0712 000 009") => submitPledge(LINK, undefined, form({ name: "Late One", phone, amount: "10,000" }));

describe("a pledge link", () => {
  test.each<[EventStatus, boolean]>([
    ["COLLECTING", true],
    ["POSTPONED", true],
    ["CLOSED", false],
    ["CANCELLED", false],
    ["ARCHIVED", false],
  ])("when %s", async (status, open) => {
    await be(status);
    expect((await findWorkingLink(LINK)) !== null).toBe(open);
    expect(await findLink(LINK)).toMatchObject({ open, eventName: "Test Event" });
    expect(await pledge()).toMatchObject(open ? { status: "sent" } : { formError: expect.stringContaining("isn't collecting") });
    expect(await prisma.contributor.count()).toBe(open ? 2 : 1);
  });
});

test("when closed, members still record payments and pledges", async () => {
  await be("CLOSED");
  expect(await recordPayment(event.slug, asha.id, crypto.randomUUID(), undefined, form({ amount: "5,000" }))).toMatchObject({ status: "saved" });
  expect(await createContributor(event.slug, undefined, form({ name: "Baraka", phone: "", pledge: "9,000" }))).toMatchObject({ status: "saved" });
});

describe("messages that go out by themselves", () => {
  const rule = (trigger: string, templateKey: string) => prisma.messageRule.create({ data: { eventId: event.id, trigger, templateKey } });

  test.each<[EventStatus, string[]]>([
    ["COLLECTING", ["deadline", "payment_recorded", "wedding"]],
    ["CLOSED", ["payment_recorded", "wedding"]],
    ["POSTPONED", ["payment_recorded"]],
    ["CANCELLED", []],
  ])("when %s", async (status, sent) => {
    await prisma.event.update({
      where: { id: event.id },
      data: { weddingDate: new Date("2030-06-05"), contributionDeadline: new Date("2030-06-05"), venue: "Hall", weddingTime: "14:00" },
    });
    await prisma.messageTemplate.create({
      data: { eventId: event.id, key: "own_x", name: "X", category: "Thanks", audience: "contributors", texts: { create: { language: "SW", version: 1, body: "Habari {{guest}}" } } },
    });
    await rule("payment_recorded", "payment_received");
    await rule("wedding", "own_x");
    await rule("deadline", "own_x");
    const work = async () => {
      await recordPayment(event.slug, asha.id, crypto.randomUUID(), undefined, form({ amount: "5,000" }));
      await queueDated(NOON);
    };
    await be(status);
    await work();
    expect((await prisma.message.findMany({ orderBy: { trigger: "asc" } })).map((m) => m.trigger)).toEqual(sent);

    // Those already waiting stop the same way.
    await prisma.message.deleteMany();
    await be("COLLECTING");
    await work();
    await be(status);
    while (await sendNext(pretendProvider, NOON));
    const went = await prisma.message.findMany({ where: { status: "SENT" }, orderBy: { trigger: "asc" } });
    expect(went.map((m) => m.trigger)).toEqual(sent);
  });

  test("guests are asked again only while collecting", async () => {
    const guest = await prisma.contributor.create({ data: { eventId: event.id, name: "Guest", phone: "+255712000005", collectorId: owner.id } });
    await prisma.message.create({
      data: {
        eventId: event.id, contributorId: guest.id, sentById: owner.id, step: 1, templateKey: "contribution_invitation",
        language: "SW", parts: 1, status: "DELIVERED", sentAt: new Date("2030-05-01"), createdAt: new Date("2030-05-01"),
      },
    });
    for (const status of ["CLOSED", "POSTPONED", "CANCELLED", "ARCHIVED"] as const) {
      await be(status);
      expect(await queueFollowUps(NOON)).toBe(0);
    }
    await be("COLLECTING");
    expect(await queueFollowUps(NOON)).toBe(1);
  });
});

describe("an archived event", () => {
  test("can be read by everyone who could, and changed by nobody", async () => {
    const treasurer = await addMember(event, "Treasurer");
    const before = visibleNav((await getEventForMember(event.slug, owner.id))!.me).map((item) => item.title);
    await be("ARCHIVED");
    expect(visibleNav((await getEventForMember(event.slug, owner.id))!.me).map((item) => item.title)).toEqual(before);
    const roleId = (await prisma.role.findFirstOrThrow({ where: { eventId: event.id } })).id;
    const { slug } = event;
    for (const user of [owner, treasurer]) {
      await signInAs(user);
      for (const action of [
        () => recordPayment(slug, asha.id, crypto.randomUUID(), undefined, form({ amount: "5,000" })),
        () => createContributor(slug, undefined, form({ name: "Baraka", pledge: "9,000" })),
        () => deleteContributor(slug, asha.id),
        () => createBudgetItem(slug, undefined, form({ name: "Hall", planned: "5,000" })),
        () => createInvitation(slug, undefined, form({ phone: "0755 000 009", roleId })),
        () => createRole(slug, undefined, form({ name: "New role" })),
      ]) {
        await expect(action()).rejects.toThrow("Not allowed");
      }
    }
    expect((await getEventForMember(slug, treasurer.id))!.me.permissions).toContain("see_all_contributors");
  });

  test("can be opened again by whoever manages the event", async () => {
    await be("ARCHIVED");
    await signInAs(await addMember(event, "Treasurer"));
    await expect(saveDetails(event.slug, undefined, form({ status: "COLLECTING" }))).rejects.toThrow("Not allowed");
    await signInAs(owner);
    expect(await saveDetails(event.slug, undefined, form({ status: "COLLECTING" }))).toMatchObject({ status: "saved" });
    expect((await getEventForMember(event.slug, owner.id))!.me.isOwner).toBe(true);
    expect(await prisma.activity.findFirstOrThrow()).toMatchObject({ changes: [{ what: "Status", before: "Archived", after: "Collecting" }] });
  });
});

describe("the new details", () => {
  test("are saved as they should be, and a status left out stays", async () => {
    await be("CLOSED");
    const typed = { location: "Sam Nujoma Road", contactName: "Neema", contactPhone: "0713222333", paymentWays: ["Cash", "M-Pesa", "Shells"], description: "Two days." };
    expect(await saveDetails(event.slug, undefined, form(typed))).toMatchObject({ status: "saved", values: { contactPhone: "0713 222 333" } });
    expect(await prisma.event.findUnique({ where: { id: event.id } })).toMatchObject({
      status: "CLOSED",
      location: "Sam Nujoma Road",
      contactPhone: "+255713222333",
      paymentWays: ["M-Pesa", "Cash"],
    });
    const { valuesOf } = await valueReader(event.id, { totals: false }, NOON);
    const person = await prisma.contributor.findUniqueOrThrow({ where: { id: asha.id }, select: PERSON });
    expect(await valuesOf(person, null, "EN")).toMatchObject({
      wedding_location: "Sam Nujoma Road",
      wedding_contact: "Neema 0713 222 333",
      payment_ways: "M-Pesa, Cash",
    });
    expect(await missingDetails(event.id)).not.toContain("wedding_contact");
    expect(await saveDetails(event.slug, undefined, form({ contactPhone: "12", description: "a".repeat(501) }))).toMatchObject({
      status: "error",
      errors: { contactPhone: expect.any(String), description: expect.any(String) },
    });
    await expect(saveDetails(event.slug, undefined, form({ status: "GONE" }))).rejects.toThrow("Invalid status");
  });
});

test("days are counted by the calendar in Tanzania", () => {
  const day = new Date("2027-06-12");
  expect(formatDay(day)).toBe("Jun 12, 2027");
  // 22:30 in London is already the next day there.
  expect(daysUntil(day, new Date("2027-06-11T21:30:00Z"))).toBe("today");
  expect(daysUntil(day, new Date("2027-06-11T20:30:00Z"))).toBe("in 1 day");
  expect(daysUntil(day, new Date("2027-06-17T09:00:00Z"))).toBe("5 days ago");
  expect(Object.keys(STATUSES)).toHaveLength(5);
});
