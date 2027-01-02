import { readSheet } from "read-excel-file/node";
import { beforeEach, describe, expect, test } from "vitest";
import { GET } from "@/app/e/[slug]/reports/download/route";
import { endOfDay, localTime, startOfDay } from "@/lib/dates";
import { getEventContext } from "@/lib/event-context";
import { getDashboardFigures } from "@/lib/dashboard";
import { personFor } from "@/lib/payments";
import type { Permission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { toCsv } from "@/lib/report-files";
import { loadReport, reportsFor } from "@/lib/reports";
import { statementLines, statementText } from "@/lib/statement";
import { addMember, createEvent, signInAs, signOut } from "./helpers";

let world: Awaited<ReturnType<typeof setUp>>;
async function setUp() {
  const { event, owner } = await createEvent("Asha & Juma");
  const juma = await addMember(event, "Committee");
  const family = await prisma.group.create({ data: { eventId: event.id, name: "Family" } });
  const add = (name: string, phone: string, pledgeAmount: number, collectorId: string, more = {}) =>
    prisma.contributor.create({ data: { eventId: event.id, name, phone, pledgeAmount, collectorId, ...more } });
  const baba = await add("Baba", "+255712000001", 100_000, owner.id, { groupId: family.id, createdAt: new Date("2026-11-01T10:00:00Z") });
  const mama = await add("Mama", "+255712000002", 50_000, juma.id);
  const guest = await add("Guest", "+255712000003", 0, juma.id);
  const pay = (contributorId: string, amount: number, createdAt: string, voided = false) =>
    prisma.payment.create({
      data: {
        eventId: event.id, contributorId, amount, submissionId: crypto.randomUUID(), recordedById: owner.id,
        createdAt: new Date(createdAt), ...(voided && { voidedAt: new Date("2026-12-20T10:00:00Z"), voidReason: "Typed twice" }),
      },
    });
  await pay(baba.id, 40_000, "2026-12-01T10:00:00Z");
  await pay(baba.id, 40_000, "2026-12-01T10:01:00Z", true);
  // One in the night, which is already the next day in Tanzania.
  await pay(mama.id, 60_000, "2026-12-09T22:30:00Z");
  const change = (contributorId: string, kind: string, before: number, after: number, at: string) =>
    prisma.activity.create({
      data: { eventId: event.id, contributorId, kind, changes: [{ what: "Pledge", before, after }], reason: "Private note", createdAt: new Date(at) },
    });
  await change(baba.id, "pledge_changed", 150_000, 100_000, "2026-12-05T10:00:00Z");
  await change(mama.id, "person_added", 0, 50_000, "2026-12-08T10:00:00Z");
  return { event, owner, juma, family, baba, mama, guest };
}
beforeEach(async () => void (world = await setUp()));

async function report(user: { id: string }, query: Record<string, string>) {
  await signInAs(user);
  const { event, me } = await getEventContext(world.event.slug);
  const found = await loadReport(event, me, query);
  if (!found) throw new Error("No report");
  return { ...found.report, key: found.key, names: found.report.rows.map((row) => row[found.key === "payments" ? 1 : 0]) };
}
const give = (...extraPermissions: Permission[]) =>
  prisma.membership.updateMany({ where: { userId: world.juma.id }, data: { extraPermissions } });
const download = (query: string, slug = world.event.slug) =>
  GET(new Request(`http://x/?${query}`), { params: Promise.resolve({ slug }) });

test("days are those of Tanzania", () => {
  expect(startOfDay("2026-12-10")?.toISOString()).toBe("2026-12-09T21:00:00.000Z");
  expect(endOfDay(startOfDay("2026-12-10")!).toISOString()).toBe("2026-12-10T21:00:00.000Z");
  expect([startOfDay("2026-02-30"), startOfDay("x"), startOfDay(undefined), startOfDay("2026-13-01")]).toEqual(Array(4).fill(undefined));
  expect(localTime(new Date("2026-12-09T22:30:00Z"))).toBe("2026-12-10 01:30");
});

describe("reports", () => {
  test("agree with the dashboard, without voided payments", async () => {
    const { owner } = world;
    const summary = await report(owner, {});
    const { event, me } = await getEventContext(world.event.slug);
    const { contributions } = await getDashboardFigures(event.id, me);
    expect(summary.totals).toEqual(["Everyone", 2, contributions!.totalPledged, contributions!.totalReceived, contributions!.totalOwed]);
    expect(summary.totals).toEqual(["Everyone", 2, 150_000, 100_000, 60_000]);
    expect(summary.rows).toEqual([
      ["Paid in full", 1, 50_000, 60_000, 0],
      ["Partly paid", 1, 100_000, 40_000, 60_000],
      ["Not paid", 0, 0, 0, 0],
      ["Group: Family", 1, 100_000, 40_000, 60_000],
      ["Group: No group", 1, 50_000, 60_000, 0],
    ]);
    expect(summary.facts).toContainEqual({ label: "Voided payments (1), not counted", value: 40_000 });

    expect((await report(owner, { report: "contributors" })).totals!.slice(-4)).toEqual([150_000, 100_000, 60_000, null]);
    expect((await report(owner, { report: "payments" })).totals![3]).toBe(100_000);
    expect((await report(owner, { report: "owing" })).rows).toEqual([["Baba", "0712 000 001", "Family", 100_000, 40_000, 60_000]]);
  });

  test("tell the first pledge and the one now", async () => {
    const { rows } = await report(world.owner, { report: "pledges" });
    expect(rows.map((r) => [r[0], r[3], r[4], (r[2] as Date).toISOString().slice(0, 10)])).toEqual([
      ["Baba", 150_000, 100_000, "2026-11-01"],
      ["Mama", 50_000, 50_000, "2026-12-08"],
    ]);
    expect((await report(world.owner, { report: "pledges", from: "2026-12-01" })).names).toEqual(["Mama"]);
  });

  test("are narrowed by date, group and status", async () => {
    const { owner, family } = world;
    const names = async (query: Record<string, string>) => (await report(owner, query)).names;
    expect(await names({ report: "payments", from: "2026-12-10", to: "2026-12-10" })).toEqual(["Mama"]);
    expect(await names({ report: "payments", to: "2026-12-09" })).toEqual(["Baba", "Baba"]);
    expect(await names({ report: "payments", status: "voided" })).toEqual(["Baba"]);
    expect(await names({ report: "payments", group: family.id, status: "counted" })).toEqual(["Baba"]);
    expect(await names({ report: "contributors", status: "none" })).toEqual(["Guest"]);
    expect(await names({ report: "contributors", status: "paid" })).toEqual(["Mama"]);
    // What isn't a filter of the report is left out.
    expect(await names({ report: "contributors", status: "nonsense", group: "other" })).toEqual(["Baba", "Guest", "Mama"]);
  });

  test("hold only what the member may see", async () => {
    const { event, juma } = world;
    await signInAs(juma);
    const { me } = await getEventContext(event.slug);
    expect(reportsFor(me)).toEqual(["contributors", "pledges", "payments", "owing"]);
    const mine = await report(juma, { report: "contributors" });
    expect(mine.names).toEqual(["Guest", "Mama"]);
    expect(mine.columns.map((c) => c.title)).not.toContain("Collected by");
    expect((await report(juma, { report: "payments" })).names).toEqual(["Mama"]);
    // One they may not see becomes one they may.
    expect((await report(juma, { report: "summary" })).key).toBe("contributors");

    // Everyone's people, but only their own people's payments.
    await give("see_all_contributors");
    const all = await report(juma, { report: "contributors", status: "paid" });
    expect(all.names).toEqual(["Baba", "Guest", "Mama"]);
    expect(all.columns.map((c) => c.title)).not.toContain("Paid");
    // Everyone's payments, but only their own people: names and amounts.
    await give("see_all_payments");
    const payments = await report(juma, { report: "payments", group: world.family.id });
    expect(payments.names).toEqual(["Baba", "Baba", "Mama"]);
    expect(payments.columns.map((c) => c.title)).not.toContain("Group");
  });
});

describe("downloads", () => {
  test("open in Excel with real numbers and dates", async () => {
    const { event, owner } = world;
    await signInAs(owner);
    const answer = await download("report=payments&status=counted");
    expect(answer.headers.get("Content-Disposition")).toMatch(/^attachment; filename="[\w-]+-payments-\d{4}-\d\d-\d\d\.xlsx"$/);
    const rows = await readSheet(Buffer.from(await answer.arrayBuffer()));
    expect(rows[0][0]).toBe("Asha & Juma: Payments");
    expect(rows[1][0]).toContain("Status: Counted");
    const table = rows.slice(rows.findIndex((row) => row[0] === "Received"));
    expect(table[1]).toEqual([new Date("2026-12-01T13:00:00Z"), "Baba", "Family", 40_000, "Owner", "Counted"]);
    expect(table.at(-1)).toEqual(["Total without voided", null, null, 100_000, null, null]);
    expect(await prisma.activity.findFirst({ where: { eventId: event.id, kind: "report_downloaded" } })).toMatchObject({
      subject: "Payments",
      actorId: owner.id,
    });
  });

  test("a CSV runs no formulas", async () => {
    const csv = toCsv(
      { title: "T", description: "", facts: [], columns: [{ title: "Name", kind: "text" }, { title: "Pledged", kind: "amount" }], rows: [["=1+1", -5], ['A "b", c', 2], ["@x", null]], totals: null },
      { event: "E", narrowed: "", made: new Date(0) },
    );
    expect(csv.split("\r\n").slice(4, 7)).toEqual(["'=1+1,-5", '"A ""b"", c",2', "'@x,"]);
    expect(csv.startsWith("\uFEFFE: T")).toBe(true);
  });

  test("need their own permission", async () => {
    const { event, juma } = world;
    signOut();
    expect((await download("report=payments")).status).toBe(404);
    await signInAs(juma);
    expect((await download("report=payments")).status).toBe(404);
    await give("see_reports");
    expect((await download("report=payments")).status).toBe(404);
    await give("download_reports");
    const answer = await download("report=payments&format=csv");
    expect(answer.status).toBe(200);
    expect(await answer.text()).not.toContain("Baba");
    // Not silently another report.
    expect((await download("report=summary")).status).toBe(404);
    await prisma.event.update({ where: { id: event.id }, data: { status: "ARCHIVED" } });
    expect((await download("report=payments")).status).toBe(200);
    await signInAs((await createEvent("Other")).owner);
    expect((await download("report=payments")).status).toBe(404);
  });
});

describe("a statement", () => {
  const personOf = async (user: { id: string }, id: string) => {
    await signInAs(user);
    const { event, me } = await getEventContext(world.event.slug);
    return (await personFor(me, event.id, id))!;
  };

  test("adds up from the first pledge to the balance", async () => {
    const found = await personOf(world.owner, world.baba.id);
    expect(statementLines(found).map(({ what, amount, owed }) => [what, amount, owed])).toEqual([
      ["made", 150_000, 150_000],
      ["payment", 40_000, 110_000],
      ["payment", 40_000, 70_000],
      ["changed", 100_000, 20_000],
      ["voided", -40_000, 60_000],
    ]);
    const text = statementText("Asha & Juma", "SW", found);
    expect(text).toContain("Salio la ahadi: TZS 60,000");
    expect(text).not.toContain("Private note");
    expect(statementText("E", "EN", await personOf(world.owner, world.mama.id))).toContain("Beyond the pledge: TZS 10,000");
  });

  test("works for someone who pledged before the history was kept", async () => {
    await prisma.activity.deleteMany({ where: { contributorId: world.baba.id } });
    expect(statementLines(await personOf(world.owner, world.baba.id))[0]).toMatchObject({ what: "made", amount: 100_000 });
  });
});
