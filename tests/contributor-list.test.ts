import { describe, expect, test } from "vitest";
import { pageOfContributors } from "@/lib/contributors";
import { listHref, pageNumbers, readListParams } from "@/lib/list-params";
import { prisma } from "@/lib/prisma";
import { createEvent } from "./helpers";

const ALL = { search: "", page: 1, pageSize: 10 };

/** Adds people so that the last one is the newest. */
function add(event: { id: string }, people: { name: string; phone?: string }[]) {
  return prisma.contributor.createMany({
    data: people.map((person, i) => ({ ...person, eventId: event.id, createdAt: new Date(2026, 0, 1, 0, i) })),
  });
}

describe("a page of contributors", () => {
  test("holds the newest first, and together the pages hold everyone once", async () => {
    const { event } = await createEvent();
    await add(event, Array.from({ length: 23 }, (_, i) => ({ name: `Person ${i + 1}` })));

    const pages = await Promise.all([1, 2, 3].map((page) => pageOfContributors(event.id, "everyone", { ...ALL, page })));
    expect(pages.map((p) => p.contributors.length)).toEqual([10, 10, 3]);
    expect(pages.flatMap((p) => p.contributors.map((c) => c.name))).toEqual(
      Array.from({ length: 23 }, (_, i) => `Person ${23 - i}`),
    );
    expect(pages[0]).toMatchObject({ total: 23, matches: 23, page: 1, pageCount: 3 });
    expect((await pageOfContributors(event.id, "everyone", { ...ALL, pageSize: 50 })).contributors).toHaveLength(23);
  });

  test("past the end is the last page, and an empty event has one empty page", async () => {
    const { event } = await createEvent();
    expect(await pageOfContributors(event.id, "everyone", { ...ALL, page: 9 })).toEqual({
      contributors: [],
      total: 0,
      matches: 0,
      page: 1,
      pageCount: 1,
    });
    await add(event, Array.from({ length: 11 }, (_, i) => ({ name: `Person ${i + 1}` })));
    const last = await pageOfContributors(event.id, "everyone", { ...ALL, page: 9 });
    expect([last.page, last.contributors.map((c) => c.name)]).toEqual([2, ["Person 1"]]);
  });

  test("shows each person's balance without voided payments", async () => {
    const { event } = await createEvent();
    const { id: contributorId } = await prisma.contributor.create({
      data: { eventId: event.id, name: "Asha", pledgeAmount: 50_000 },
    });
    const payment = { eventId: event.id, contributorId, receivedOn: new Date("2026-12-01"), method: "CASH" as const };
    await prisma.payment.createMany({
      data: [
        { ...payment, amount: 20_000, submissionId: "a" },
        { ...payment, amount: 9_000, submissionId: "b", voidedAt: new Date() },
      ],
    });
    expect((await pageOfContributors(event.id, "everyone", ALL)).contributors).toMatchObject([
      { paid: 20_000, owed: 30_000, extra: 0 },
    ]);
  });
});

describe("searching contributors", () => {
  test.each([
    ["asha", ["Asha Juma"]],
    ["juma ASHA", ["Asha Juma"]],
    ["um", ["Juma Ali", "Asha Juma"]],
    ["0712 345", ["Asha Juma"]],
    ["+255712345678", ["Asha Juma"]],
    ["255712345678", ["Asha Juma"]],
    ["+255 0712 345 678", ["Asha Juma"]],
    ["00255 712 345 678", ["Asha Juma"]],
    ["255 713", ["Juma Ali"]],
    ["678", ["Asha Juma"]],
    ["713-000", ["Juma Ali"]],
    ["Table 7", ["Table 7"]],
    ["7", ["Table 7", "Juma Ali", "Asha Juma"]],
    ["0", ["100% Friends"]],
    ["%", ["100% Friends"]],
    ["_", ["Under_score"]],
    ["\\", []],
    ["nobody", []],
  ])("%j finds %j", async (search, names) => {
    const { event } = await createEvent("First");
    const other = await createEvent("Second");
    await add(event, [
      { name: "Asha Juma", phone: "+255712345678" },
      { name: "Juma Ali", phone: "+255713000111" },
      { name: "100% Friends" },
      { name: "Under_score" },
      { name: "Table 7" },
    ]);
    // The same people elsewhere must never show up or be counted.
    await add(other.event, [{ name: "Asha Juma 0 7 % _", phone: "+255712345678" }]);

    const found = await pageOfContributors(event.id, "everyone", { ...ALL, search });
    expect(found.contributors.map((c) => c.name)).toEqual(names);
    expect([found.matches, found.total]).toEqual([names.length, 5]);
  });
});

describe("list settings in the address", () => {
  test("are read, with defaults for anything missing or invalid", () => {
    expect(readListParams({ q: "  Asha \n Juma\0 ", page: "3", size: "50" })).toEqual({
      search: "Asha Juma",
      page: 3,
      pageSize: 50,
    });
    for (const bad of [
      {},
      { page: "0", size: "7" },
      { page: "-1", size: "1000000" },
      { page: "1.5", size: "" },
      { page: "99999999999999999999" },
      { q: ["a", "b"], page: ["2", "3"] },
    ]) {
      expect(readListParams(bad)).toEqual(ALL);
    }
    expect(readListParams({ q: "x".repeat(500) }).search).toHaveLength(100);
  });

  test("are written without defaults, and read back the same", () => {
    expect(listHref("/list", ALL)).toBe("/list");
    const settings = { search: "a&b +255", page: 2, pageSize: 20 };
    const url = new URL(listHref("/list", settings), "http://localhost");
    expect(readListParams(Object.fromEntries(url.searchParams))).toEqual(settings);
  });
});

test.each([
  [1, 1, [1]],
  [1, 3, [1, 2, 3]],
  [1, 15, [1, 2, "gap", 15]],
  [4, 15, [1, 2, 3, 4, 5, "gap", 15]],
  [8, 15, [1, "gap", 7, 8, 9, "gap", 15]],
  [15, 15, [1, "gap", 14, 15]],
])("on page %i of %i, the numbers offered are %j", (page, pageCount, expected) => {
  expect(pageNumbers(page, pageCount)).toEqual(expected);
});
