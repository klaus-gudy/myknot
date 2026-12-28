import { describe, expect, test } from "vitest";
import { pageOfContributors } from "@/lib/contributors";
import { CONTRIBUTOR_COLUMNS, type ContributorSort } from "@/lib/contributor-sort";
import { listHref, pageNumbers, readListParams } from "@/lib/list-params";
import { nextSort, readSort, sortedHref } from "@/lib/list-sort";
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
    const payment = { eventId: event.id, contributorId };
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

describe("sorting contributors", () => {
  async function sorted(by: ContributorSort["by"], descending: boolean, params = {}) {
    const { event } = await createEvent();
    const pay = (amount: number) => ({ create: { eventId: event.id, amount, submissionId: crypto.randomUUID() } });
    const people = [
      { name: "Zawadi", pledgeAmount: 90_000, payments: pay(80_000) }, // 10,000 left
      { name: "asha", pledgeAmount: 50_000 }, // 50,000 left
      { name: "Baraka", pledgeAmount: 20_000, payments: pay(30_000) }, // 10,000 extra
      { name: "Chuma", pledgeAmount: 0 },
      { name: "Daudi", pledgeAmount: 20_000, payments: pay(20_000) },
    ];
    for (const [i, person] of people.entries()) {
      await prisma.contributor.create({ data: { ...person, eventId: event.id, createdAt: new Date(2026, 0, 1, 0, i) } });
    }
    const other = await createEvent("Other");
    await add(other.event, [{ name: "Aaa elsewhere" }]);
    const found = await pageOfContributors(event.id, "everyone", { ...ALL, ...params }, { by, descending });
    return found.contributors.map((c) => c.name);
  }

  // Equal ones stay newest first: Daudi before Baraka, and before Chuma.
  test.each([
    ["name", false, ["asha", "Baraka", "Chuma", "Daudi", "Zawadi"]],
    ["name", true, ["Zawadi", "Daudi", "Chuma", "Baraka", "asha"]],
    ["pledged", true, ["Zawadi", "asha", "Daudi", "Baraka", "Chuma"]],
    ["pledged", false, ["Chuma", "Daudi", "Baraka", "asha", "Zawadi"]],
    ["balance", true, ["asha", "Zawadi", "Daudi", "Chuma", "Baraka"]],
    ["balance", false, ["Baraka", "Daudi", "Chuma", "Zawadi", "asha"]],
  ] as const)("by %s, descending: %s", async (by, descending, names) => {
    expect(await sorted(by, descending)).toEqual(names);
  });

  test("covers the whole list, not one page of it, and only those found", async () => {
    expect(await sorted("balance", true, { pageSize: 2, page: 2 })).toEqual(["Daudi", "Chuma"]);
    expect(await sorted("name", false, { search: "da" })).toEqual(["Daudi"]);
  });

  test("is kept in the address with the list's other settings", () => {
    const sort = { by: "balance", descending: true } as const;
    for (const path of ["/c", "/c?member=none"]) {
      const url = new URL(listHref(sortedHref(path, sort), { search: "a", page: 2, pageSize: 20 }), "http://localhost");
      expect(readSort(Object.fromEntries(url.searchParams), CONTRIBUTOR_COLUMNS)).toEqual(sort);
      expect(url.search).toContain(new URL(path, "http://localhost").search);
    }
    expect(sortedHref("/c", null)).toBe("/c");
    for (const bad of [undefined, "", "-", "phone", "--name", ["name", "name"]]) {
      expect(readSort({ sort: bad }, CONTRIBUTOR_COLUMNS)).toBeNull();
    }
  });

  test("goes one way, the other way, then back to newest first", () => {
    const presses = (by: ContributorSort["by"]) => {
      const first = nextSort({ by: by === "name" ? "balance" : "name", descending: true }, by);
      const second = nextSort(first, by);
      return [first?.descending, second?.descending, nextSort(second, by)];
    };
    expect(presses("name")).toEqual([false, true, null]);
    expect(presses("pledged")).toEqual([true, false, null]);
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
