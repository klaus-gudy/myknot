import { beforeEach, describe, expect, test } from "vitest";
import { importContributors, previewImport } from "@/app/actions/contributor-import";
import { MAX_ROWS, MAX_TEXT, readImport } from "@/lib/contributor-import";
import type { Permission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { addMember, createEvent, redirectOf, signInAs, signOut } from "./helpers";

/** Each row as "row name | phone | pledge" as saved, or "row !problem". */
function read(text: string) {
  const list = readImport(text);
  if ("error" in list) return list.error;
  return list.rows.map(({ row, data, problem }) =>
    data ? `${row} ${data.name} | ${data.phone} | ${data.pledgeAmount}` : `${row} !${problem}`,
  );
}
const ASHA = "Asha Juma | +255712345678 | 50000";

describe("reading a list", () => {
  test.each([
    ["pasted from a spreadsheet", "Asha Juma\t0712 345 678\t50,000\nBaraka\t\t", [`1 ${ASHA}`, "2 Baraka | null | 0"]],
    ["with commas", 'Asha Juma,0712345678,"50,000"\r\nBaraka,,\r\n', [`1 ${ASHA}`, "2 Baraka | null | 0"]],
    ["with semicolons", "Asha Juma;0712345678;50000", [`1 ${ASHA}`]],
    ["with titles in another order", "Phone,Notes,Pledge,Name\n0712345678,hi,50000,Asha Juma", [`2 ${ASHA}`]],
    ["with Swahili titles", "Jina\tNamba ya simu\tAhadi (TZS)\nAsha Juma\t0712345678\t50000", [`2 ${ASHA}`]],
    ["with a heading above the titles", "Family list\n\nName,Phone,Pledge\nAsha Juma,0712345678,50000", [`4 ${ASHA}`]],
    ["of names only", "Asha Juma\n\n  Baraka   Ali \n", ["1 Asha Juma | null | 0", "3 Baraka Ali | null | 0"]],
    ["with a line break inside a cell", '"Asha\nJuma",0712345678,50000\nBaraka', [`1 ${ASHA}`, "2 Baraka | null | 0"]],
    ["with quotes in a name", '"Mama ""Asha""",,\nJuma "JJ" Ali,,', ['1 Mama "Asha" | null | 0', '2 Juma "JJ" Ali | null | 0']],
    ["saved by Excel with a hidden mark", "\uFEFFName,Phone\nAsha Juma,", ["2 Asha Juma | null | 0"]],
  ])("%s", (_, text, rows) => {
    expect(read(text)).toEqual(rows);
  });

  test.each(["0712345678", "0712 345 678", "712345678", "255712345678", "+255712345678", "+255 712-345-678", "00255712345678"])(
    "reads the phone %s as the same person",
    (phone) => expect(read(`Asha Juma\t${phone}\t50000`)).toEqual([`1 ${ASHA}`]),
  );

  test.each(["50000", "50,000", "50,000.00", "50000.0", "TZS 50,000", "Tsh 50,000", "tshs. 50,000", "50,000/=", "50,000 TZS"])(
    "reads the amount %s",
    (amount) => expect(read(`Asha Juma\t0712345678\t${amount}`)).toEqual([`1 ${ASHA}`]),
  );

  test.each([
    ["A\t\t", "Enter a name"],
    ["\t0712345678\t", "name is missing"],
    ["12\t0712345678\t", "doesn't look like a name"],
    ["Asha\t12345\t", "Enter a number"],
    ["Asha\t2.55713E+11\t", "Enter a number"],
    ["Asha\t\t-500", "whole amount"],
    ["Asha\t\t50.000", "whole amount"],
    ["Asha\t\t50k", "whole amount"],
    ["Asha\t\t9999999999", "whole amount"],
    ["Asha\t0712345678\t500\tpaid", "too many columns"],
    ["Total\t\t500000", "looks like a total"],
    ["Jumla\t\t500000", "looks like a total"],
    ["As\uFFFDa\t\t", "CSV UTF-8"],
    // Must never be read as a pledge of 50.
    ["Asha,0712345678,50,000", "splits it in two"],
    ["Name,Phone,Pledge,Notes\nAsha,0712345678,50,000", "splits it in two"],
    ["Name,Phone,Pledge\nAsha,0712345678,1,500,000", "splits it in two"],
  ])("explains what is wrong with %j", (text, problem) => {
    expect(read(text)).toEqual([expect.stringMatching(new RegExp(`^\\d !.*${problem}`))]);
  });

  test.each([
    ["", "no people"],
    ["Name,Phone\n", "no people"],
    ["Phone,Pledge\n0712345678,5", 'no "Name" column'],
    ['"Asha,0712345678', "never closes"],
    ["PK\u0003\u0004stuff", "can't be read"],
    ["x".repeat(MAX_TEXT + 1), "too long"],
    ["Asha\n".repeat(MAX_ROWS + 1), `at most ${MAX_ROWS}`],
  ])("refuses a list it can't use (%#)", (text, error) => {
    expect(read(text)).toEqual(expect.stringContaining(error));
  });

  test("names the columns it doesn't use", () => {
    expect(readImport("No.,Name,Paid\n1,Asha,500")).toMatchObject({ ignored: ["No.", "Paid"] });
    expect(readImport("Asha\n".repeat(MAX_ROWS))).toMatchObject({ rows: { length: MAX_ROWS } });
  });
});

describe("importing", () => {
  let world: Awaited<ReturnType<typeof setUp>>;
  async function setUp() {
    const { event, owner } = await createEvent();
    const neema = await addMember(event, "Committee");
    const juma = await addMember(event, "Committee");
    const add = (name: string, phone: string | null, collectorId: string) =>
      prisma.contributor.create({ data: { eventId: event.id, name, phone, pledgeAmount: 1_000, collectorId } });
    const mine = await add("Mine Already", "+255712000001", neema.id);
    const noPhone = await add("No Phone", null, neema.id);
    const jumas = await add("Hidden Person", "+255712000002", juma.id);
    await signInAs(neema);
    return { event, owner, neema, juma, before: [mine, noPhone, jumas] };
  }
  beforeEach(async () => void (world = await setUp()));

  const preview = (text: string) => previewImport(world.event.slug, text);
  const run = (text: string) => importContributors(world.event.slug, text);
  const count = () => prisma.contributor.count();

  const LIST = [
    "New One\t0712000003\t5000",
    "Changed Name\t255712000001\t99000",
    "Somebody\t+255712000002\t99000",
    "New Again\t+255 712 000 003\t7000",
    "no phone\t\t99000",
    "Twice\t\t4000",
    "TWICE\t\t4000",
    "Bad\t123\t",
    "Unreachable\t\t",
  ].join("\n");

  test("previews every row and saves nothing", async () => {
    const result = await preview(LIST);
    if ("error" in result) throw new Error(result.error);
    expect(result.rows.map((r) => [r.row, r.result, r.reason])).toEqual([
      [1, "add", null],
      [2, "skip", "Already on the list."],
      [3, "skip", "Already in the event, but not with your people."],
      [4, "skip", "Same phone as row 1."],
      [5, "skip", expect.stringContaining("already on the list")],
      [6, "add", null],
      [7, "skip", expect.stringContaining("Same name as row 6")],
      [8, "fix", expect.stringContaining("Enter a number")],
      [9, "fix", "Enter a phone number, or what they pledged."],
    ]);
    // Shown as understood, so mistakes in reading are easy to spot. Bad rows stay as typed.
    expect(result.rows[0].values).toEqual({ name: "New One", phone: "0712 000 003", pledge: "TZS 5,000" });
    expect(result.rows[7].values).toEqual({ name: "Bad", phone: "123", pledge: "" });
    // Nothing about the other member's person.
    expect(JSON.stringify(result)).not.toContain("Hidden");
    expect(await count()).toBe(3);
  });

  test("adds what the preview said, as the member's own people, and changes nobody", async () => {
    expect(await run(LIST)).toEqual({ added: 2, filled: 0, left: 7 });
    const added = await prisma.contributor.findMany({
      where: { id: { notIn: world.before.map((c) => c.id) } },
      orderBy: { name: "asc" },
    });
    const own = { eventId: world.event.id, collectorId: world.neema.id, createdById: world.neema.id };
    expect(added).toMatchObject([
      { name: "New One", phone: "+255712000003", pledgeAmount: 5_000, ...own },
      { name: "Twice", phone: null, pledgeAmount: 4_000, ...own },
    ]);
    for (const person of world.before) {
      expect(await prisma.contributor.findUnique({ where: { id: person.id } })).toEqual(person);
    }
  });

  test("the same list twice adds nobody again, even at the same moment", async () => {
    const list = "New One\t0712000003\nNo Number\t\t1000";
    const results = await Promise.all([run(list), run(list)]);
    expect(results.map((r) => "added" in r && r.added).sort()).toEqual([0, 2]);
    expect(await run(list)).toEqual({ added: 0, filled: 0, left: 2 });
    expect(await count()).toBe(5);
  });

  test("waits for another import to finish, and then sees whom it added", async () => {
    let second: ReturnType<typeof run> | undefined;
    // Stands in for a first import that is still busy when the second starts.
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "Event" WHERE "id" = ${world.event.id} FOR NO KEY UPDATE`;
      await tx.contributor.create({
        data: { eventId: world.event.id, name: "No Number", collectorId: world.neema.id },
      });
      second = run("No Number\t\t1000");
      await new Promise((resolve) => setTimeout(resolve, 500));
    });
    expect(await second).toEqual({ added: 0, filled: 0, left: 1 });
  });

  test("a name that only another member has is not given away", async () => {
    expect(await preview("Hidden Person\t\t1000")).toMatchObject({ rows: [{ result: "add", reason: null }] });
  });

  test("the same phone in another event doesn't matter", async () => {
    const other = await createEvent("Other");
    await signInAs(other.owner);
    expect(await importContributors(other.event.slug, "Mine Already\t0712000001")).toEqual({ added: 1, filled: 0, left: 0 });
    expect(await prisma.contributor.count({ where: { eventId: world.event.id } })).toBe(3);
  });

  test("someone who handles money but doesn't collect adds people as not assigned", async () => {
    const member = await addMember(world.event, "Member");
    await prisma.membership.updateMany({
      where: { userId: member.id },
      data: { extraPermissions: ["handle_contribution"] satisfies Permission[] },
    });
    await signInAs(member);
    await run("New One\t0712000003");
    expect(await prisma.contributor.findFirst({ where: { name: "New One" } })).toMatchObject({ collectorId: null });
  });

  test("a full list of 500 works", async () => {
    const list = Array.from({ length: MAX_ROWS }, (_, i) => `Person ${i}\t0713${String(i).padStart(6, "0")}\t1000`);
    expect(await run(list.join("\n"))).toEqual({ added: MAX_ROWS, filled: 0, left: 0 });
  });

  test("is refused without the permission, to outsiders and to anything but text", async () => {
    await expect(run({ length: 3 } as unknown as string)).rejects.toThrow("Invalid list");
    expect(await run("")).toEqual({ error: expect.stringContaining("no people") });
    for (const role of ["Secretary", "Member"]) {
      await signInAs(await addMember(world.event, role));
      await expect(preview("New One")).rejects.toThrow("Not allowed");
      await expect(run("New One")).rejects.toThrow("Not allowed");
    }
    await signInAs((await createEvent("Other")).owner);
    await expect(run("New One")).rejects.toThrow("Not a member");
    signOut();
    expect(await redirectOf(run("New One"))).toBe("/login");
    expect(await count()).toBe(3);
  });
});
