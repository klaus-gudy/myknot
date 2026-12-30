import { readFileSync, readdirSync } from "node:fs";
import { beforeEach, describe, expect, test } from "vitest";
import { createBudgetItem, deleteBudgetItem, recordExpense, updateBudgetItem, voidExpense } from "@/app/actions/budget";
import { visibleNav } from "@/components/event/nav";
import { coverage, loadBudget, loadBudgetItem } from "@/lib/budget";
import { getEventContext, requireView } from "@/lib/event-context";
import { DEFAULT_ROLES, PERMISSION_CHOICES, type Permission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { addMember, createEvent, roleNamed, signInAs } from "./helpers";

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
};

async function setUp() {
  const { event, owner } = await createEvent();
  const treasurer = await addMember(event, "Treasurer");
  await signInAs(treasurer);
  return { event, owner, treasurer };
}
let world: Awaited<ReturnType<typeof setUp>>;
beforeEach(async () => void (world = await setUp()));

const add = (name: string, planned = "100,000", slug = world.event.slug) => createBudgetItem(slug, undefined, form({ name, planned }));
const itemNamed = (name: string) => prisma.budgetItem.findFirstOrThrow({ where: { eventId: world.event.id, name } });
const spend = (itemId: string, amount: string, { id = crypto.randomUUID() as string, note = "" } = {}) =>
  recordExpense(world.event.slug, id, undefined, form({ itemId, amount, note }));
const expenseOf = (itemId: string) => prisma.expense.findFirstOrThrow({ where: { itemId } });
const cancel = (id: string, reason = "Wrong amount") => voidExpense(world.event.slug, id, undefined, form({ reason }));
const budget = () => loadBudget(world.event.id);

describe("items", () => {
  test("are added, changed and deleted", async () => {
    expect(await add("  Main   hall ", "3,000,000")).toEqual({ status: "saved" });
    const { id } = await itemNamed("Main hall");
    expect(await updateBudgetItem(world.event.slug, id, undefined, form({ name: "main hall", planned: "2500000" }))).toEqual({ status: "saved" });
    expect((await budget()).items).toMatchObject([{ name: "main hall", planned: 2_500_000, spent: 0, left: 2_500_000, over: 0 }]);
    expect(await deleteBudgetItem(world.event.slug, id)).toBeUndefined();
    expect((await budget()).items).toEqual([]);
    expect(await updateBudgetItem(world.event.slug, id, undefined, form({ name: "Hall", planned: "1" }))).toMatchObject({
      formError: expect.stringContaining("no longer"),
    });
  });

  test("need a name of their own and an amount", async () => {
    await add("Food");
    expect(await add("FOOD")).toMatchObject({ status: "error", name: "FOOD", nameError: expect.stringContaining("already") });
    expect(await add("")).toMatchObject({ nameError: "Enter a name." });
    expect(await add("x".repeat(81))).toMatchObject({ nameError: expect.stringContaining("80") });
    for (const wrong of ["0", "-5", "1.5", "lots", ""]) {
      expect(await add("Music", wrong)).toMatchObject({ planned: wrong, plannedError: expect.any(String) });
    }
    expect((await budget()).items).toHaveLength(1);
    // Another event can use the same name.
    const other = await createEvent("Other");
    await signInAs(other.owner);
    expect(await add("Food", "5", other.event.slug)).toEqual({ status: "saved" });
  });
});

describe("spending", () => {
  test("counts for its item and in all, and going over doesn't help another item", async () => {
    await add("Hall", "100,000");
    await add("Food", "200,000");
    const [hall, food] = [await itemNamed("Hall"), await itemNamed("Food")];
    expect(await spend(hall.id, "130,000", { note: " Deposit " })).toEqual({ status: "saved" });
    await spend(food.id, "50,000");
    expect(await budget()).toMatchObject({
      planned: 300_000,
      spent: 180_000,
      left: 150_000,
      over: 30_000,
      items: [{ name: "Hall", left: 0, over: 30_000 }, { name: "Food", left: 150_000, over: 0 }],
    });
    expect(await loadBudgetItem(world.event.id, hall.id)).toMatchObject({
      spent: 130_000,
      expenses: [{ amount: 130_000, note: "Deposit", recordedBy: { name: "Treasurer" } }],
    });
  });

  test("is refused without an item, or with a wrong amount or a long note", async () => {
    await add("Hall");
    const { id } = await itemNamed("Hall");
    expect(await spend("", "5")).toMatchObject({ itemError: expect.any(String) });
    expect(await spend("gone", "5")).toMatchObject({ formError: expect.stringContaining("no longer") });
    expect(await spend(id, "0")).toMatchObject({ itemId: id, amountError: expect.any(String) });
    expect(await spend(id, "5", { note: "x".repeat(121) })).toMatchObject({ noteError: expect.any(String) });
    expect(await prisma.expense.count({ where: { eventId: world.event.id } })).toBe(0);
  });

  test("the same form saves once, also when it is sent twice at the same moment", async () => {
    await add("Hall");
    const { id } = await itemNamed("Hall");
    const form = { id: crypto.randomUUID() };
    expect(await Promise.all([spend(id, "5,000", form), spend(id, "5,000", form)])).toEqual([{ status: "saved" }, { status: "saved" }]);
    expect(await spend(id, "6,000", form)).toMatchObject({ formError: expect.stringContaining("already recorded TZS 5,000") });
    expect((await budget()).spent).toBe(5_000);
  });

  test("a voided one stays with its reason, counts for nothing and is final", async () => {
    await add("Hall");
    const { id } = await itemNamed("Hall");
    await spend(id, "5,000");
    const expense = await expenseOf(id);
    expect(await cancel(expense.id, "x")).toMatchObject({ reasonError: expect.any(String) });
    expect(await cancel(expense.id)).toEqual({ status: "saved" });
    expect(await cancel(expense.id, "Another reason")).toMatchObject({ formError: expect.stringContaining("already voided") });
    expect(await loadBudgetItem(world.event.id, id)).toMatchObject({
      spent: 0,
      left: 100_000,
      expenses: [{ amount: 5_000, voidReason: "Wrong amount", voidedBy: { name: "Treasurer" } }],
    });
    // It still keeps the item.
    expect((await budget()).items[0].hasSpending).toBe(true);
    expect(await deleteBudgetItem(world.event.slug, id)).toEqual({ error: expect.stringContaining("has to stay") });
    expect((await budget()).items).toHaveLength(1);
  });

  test("goes when the whole event is deleted", async () => {
    await add("Hall");
    await spend((await itemNamed("Hall")).id, "5,000");
    await prisma.event.delete({ where: { id: world.event.id } });
    expect(await prisma.expense.count({ where: { eventId: world.event.id } })).toBe(0);
  });
});

test.each([
  ["enough", { collected: 500, owed: 0, spent: 200, left: 300 }, { inHand: 300, short: 0, shortAfterPledges: 0 }],
  ["short until pledges are paid", { collected: 500, owed: 100, spent: 200, left: 400 }, { inHand: 300, short: 100, shortAfterPledges: 0 }],
  ["short whatever happens", { collected: 500, owed: 50, spent: 200, left: 400 }, { inHand: 300, short: 100, shortAfterPledges: 50 }],
  ["spent more than collected", { collected: 100, owed: 0, spent: 200, left: 0 }, { inHand: -100, short: 100, shortAfterPledges: 100 }],
])("money in hand: %s", (_name, money, expected) => {
  expect(coverage(money)).toEqual(expected);
});

describe("access", () => {
  const ALL: Permission[] = ["see_budget_totals", "see_budget", "manage_budget", "record_spending", "void_spending"];

  test.each<[Permission | "nothing", string[]]>([
    ["nothing", []],
    ["see_budget", []],
    ["manage_budget", ["add", "edit", "delete"]],
    ["record_spending", ["record"]],
    ["void_spending", ["void"]],
  ])("with %s someone can only do that", async (permission, allowed) => {
    await add("Hall");
    await add("Empty");
    const [hall, empty] = [await itemNamed("Hall"), await itemNamed("Empty")];
    await spend(hall.id, "5,000");
    const expense = await expenseOf(hall.id);
    const viewer = await addMember(world.event, "Member");
    if (permission !== "nothing") {
      await prisma.membership.updateMany({ where: { userId: viewer.id }, data: { extraPermissions: [permission] } });
    }
    await signInAs(viewer);

    const { slug } = world.event;
    const { me } = await getEventContext(slug);
    expect(visibleNav(me).some((item) => item.title === "Budget")).toBe(permission !== "nothing");
    if (permission === "nothing") await expect(requireView(slug, "see_budget")).rejects.toMatchObject({ digest: expect.stringContaining("404") });
    else await requireView(slug, "see_budget");

    const actions: Record<string, () => Promise<unknown>> = {
      add: () => add("New"),
      edit: () => updateBudgetItem(slug, hall.id, undefined, form({ name: "Hall", planned: "1" })),
      delete: () => deleteBudgetItem(slug, empty.id),
      record: () => spend(hall.id, "1"),
      void: () => cancel(expense.id),
    };
    for (const [name, act] of Object.entries(actions)) {
      if (allowed.includes(name)) await act();
      else await expect(act(), name).rejects.toThrow("Not allowed");
    }
    const { items, spent } = await budget();
    expect(items.map((item) => item.name)).toEqual(allowed.includes("add") ? ["Hall", "New"] : ["Hall", "Empty"]);
    expect(spent).toBe(allowed.includes("record") ? 5_001 : allowed.includes("void") ? 0 : 5_000);
  });

  test("nobody reaches another event's budget", async () => {
    await add("Hall");
    const { id } = await itemNamed("Hall");
    await spend(id, "5,000");
    const expense = await expenseOf(id);

    const other = await createEvent("Other");
    await signInAs(other.owner);
    const { slug } = other.event;
    expect(await loadBudgetItem(other.event.id, id)).toBeNull();
    expect((await loadBudget(other.event.id)).items).toEqual([]);
    expect(await updateBudgetItem(slug, id, undefined, form({ name: "Mine", planned: "1" }))).toMatchObject({ status: "error" });
    await deleteBudgetItem(slug, id);
    expect(await recordExpense(slug, crypto.randomUUID(), undefined, form({ itemId: id, amount: "1" }))).toMatchObject({ status: "error" });
    expect(await voidExpense(slug, expense.id, undefined, form({ reason: "Not mine" }))).toMatchObject({ formError: expect.stringContaining("not be found") });
    await expect(add("Hall", "1", world.event.slug)).rejects.toThrow("Not a member");
    expect((await budget()).items).toMatchObject([{ name: "Hall", planned: 100_000, spent: 5_000 }]);
  });

  test("roles are offered every one of them, and the event itself", () => {
    const offered = PERMISSION_CHOICES.map((choice) => choice.permission);
    expect(offered).toEqual(expect.arrayContaining([...ALL, "manage_event"]));
  });

  test("whoever had the old permission gets all of them, and nobody else does", async () => {
    const { event, treasurer } = world;
    const before = (name: string) => DEFAULT_ROLES.find((role) => role.name === name)!.permissions.filter((p) => p === "manage_budget" || !ALL.includes(p));
    for (const { name } of DEFAULT_ROLES) {
      await prisma.role.updateMany({ where: { eventId: event.id, name }, data: { permissions: before(name) } });
    }
    const helper = await addMember(event, "Member");
    await prisma.membership.updateMany({ where: { userId: helper.id }, data: { extraPermissions: ["manage_budget"] } });

    // Running them again changes nothing.
    for (const change of ["budget_permissions", "budget_totals", "budget_permissions", "budget_totals"]) {
      const folder = readdirSync("prisma/migrations").find((name) => name.endsWith(`_${change}`));
      const migration = readFileSync(`prisma/migrations/${folder}/migration.sql`, "utf8");
      await prisma.$transaction((tx) => tx.$executeRawUnsafe(migration));
    }

    for (const { name, permissions } of DEFAULT_ROLES) {
      expect((await roleNamed(event, name)).permissions.toSorted(), name).toEqual(permissions.toSorted());
    }
    const extras = async (userId: string) => (await prisma.membership.findFirstOrThrow({ where: { userId } })).extraPermissions.toSorted();
    expect(await extras(helper.id)).toEqual(ALL.toSorted());
    expect(await extras(treasurer.id)).toEqual([]);
  });
});
