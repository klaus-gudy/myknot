// Fills the local development database with one large event to try the app on.
//
//   npm run db:demo              creates it, or stops if it is already there
//   npm run db:demo -- --reset   deletes that one event and makes a fresh one
//
// Every person below is made up. All of them log in with DEMO_PASSWORD, which
// is only good for a database on your own computer: the script refuses others.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { hashPassword } from "@/lib/auth/password";
import { createEventWithOwner } from "@/lib/events";
import type { Permission } from "@/lib/permissions";
import { markCompletingPayments } from "@/lib/pledge-completion";
import { generateLinkCode } from "@/lib/pledges";
import { prisma } from "@/lib/prisma";

const DEMO_PASSWORD = "karibu-demo-2026";
const EVENT = { name: "Demo Wedding", slug: "demo-wedding" };

type Member = { phone: string; name: string; roles: string[]; collects?: number; extra?: Permission[] };

// `collects` is their share of the contributors. The first one owns the event.
const COMMITTEE: Member[] = [
  { phone: "+255700900001", name: "Amina Mushi", roles: ["Chairperson"], collects: 2 },
  { phone: "+255700900002", name: "Peter Kimaro", roles: ["Secretary"] },
  { phone: "+255700900003", name: "Grace Mrema", roles: ["Treasurer"], collects: 2 },
  { phone: "+255700900004", name: "Neema Lyimo", roles: ["Committee"], collects: 6 },
  { phone: "+255700900005", name: "Juma Rashidi", roles: ["Committee"], collects: 4 },
  // Sees everyone's contributors and payments, given to them on top of their role.
  { phone: "+255700900006", name: "Halima Said", roles: ["Committee"], collects: 3, extra: ["see_all_contributors", "see_all_payments"] },
  { phone: "+255700900007", name: "Baraka Mollel", roles: ["Secretary", "Committee"], collects: 3 },
  // Has nobody yet, to see how it feels to start.
  { phone: "+255700900008", name: "Zawadi Komba", roles: ["Committee"] },
  { phone: "+255700900009", name: "Daudi Massawe", roles: ["Member"] },
  { phone: "+255700900010", name: "Rehema Swai", roles: ["Member"] },
];

const BUDGET: { name: string; planned: number; spent: [number, string][] }[] = [
  { name: "Hall", planned: 6_000_000, spent: [[3_000_000, "Deposit"], [3_000_000, "The rest"]] },
  { name: "Food and drinks", planned: 18_000_000, spent: [[5_000_000, "Deposit"]] },
  { name: "Decoration", planned: 5_000_000, spent: [[2_000_000, "Deposit"]] },
  { name: "Clothes", planned: 4_000_000, spent: [[4_600_000, "Dress, suits and shoes"]] },
  { name: "Photos and video", planned: 3_500_000, spent: [[1_000_000, "Deposit"]] },
  { name: "Music and MC", planned: 2_500_000, spent: [] },
  { name: "Transport", planned: 1_500_000, spent: [] },
];

const CONTRIBUTORS = 420;
const DAYS = 60;

const FIRST_NAMES =
  "Abdallah Agnes Aisha Ally Anna Asha Athumani Beatrice Bakari Catherine Charles Christina David Doreen Elia Elizabeth Emmanuel Esther Fatuma Frank George Gloria Hamisi Happiness Hassan Ibrahim Irene Jackson Janeth Joseph Joyce Khadija Lucas Magreth Mariam Mohamed Mwajuma Omari Paulo Pendo Ramadhani Rose Salma Samweli Sarah Stella Tatu Victor Winfrida Yusuf".split(" ");
const LAST_NAMES =
  "Ali Bakari Chuwa Haule Hamisi Juma Kahama Kapinga Kessy Kileo Kisanga Kombo Lema Lukumay Macha Magesa Makundi Malisa Marwa Masanja Mbise Mbwana Minja Mkude Mlay Mosha Mshana Msuya Mtui Mwakyusa Mwinyi Nassoro Ndosi Ngowi Nyerere Omari Pallangyo Salum Sanga Shayo Shirima Swai Tarimo Temba Urassa".split(" ");

// The same numbers every run, so the event always looks alike.
let state = 20261228;
function random(): number {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const chance = (share: number) => random() < share;
const between = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
const pick = <T>(items: T[]): T => items[between(0, items.length - 1)];
const personName = () => `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`;

const now = Date.now();
/** A moment between then and now. */
const since = (moment: number) => new Date(moment + random() * (now - moment));

function assertLocalDatabase() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (process.env.NODE_ENV === "production" || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
    throw new Error(`Refusing to add demo data: "${url.hostname}" is not a database on this computer.`);
  }
}

async function main() {
  assertLocalDatabase();

  const existing = await prisma.event.findUnique({ where: { slug: EVENT.slug }, include: { owner: true } });
  if (existing && existing.owner.phone !== COMMITTEE[0].phone) {
    throw new Error(`"${EVENT.slug}" belongs to someone else. Nothing was changed.`);
  }
  if (existing && !process.argv.includes("--reset")) {
    console.log("The demo event is already there. Add `-- --reset` to replace it with a fresh one.");
    return;
  }
  if (existing) await prisma.event.delete({ where: { id: existing.id } });

  // Accounts that exist are used as they are, so a changed password survives.
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const users = new Map<string, string>();
  for (const { phone, name } of COMMITTEE) {
    const user = await prisma.user.upsert({ where: { phone }, update: {}, create: { phone, name, passwordHash } });
    users.set(phone, user.id);
  }
  const idOf = (member: Member) => users.get(member.phone)!;
  const [chairperson, , treasurer] = COMMITTEE;

  const start = now - DAYS * 24 * 60 * 60 * 1000;
  const event = await createEventWithOwner(idOf(chairperson), EVENT.name);
  await prisma.event.update({ where: { id: event.id }, data: { slug: EVENT.slug, createdAt: new Date(start) } });
  const eventId = event.id;
  const roleId = (name: string) => event.roles.find((role) => role.name === name)!.id;

  await prisma.membership.updateMany({ where: { eventId }, data: { joinedAt: new Date(start) } });
  await prisma.membership.createMany({
    data: COMMITTEE.slice(1).map((m, i) => ({
      eventId,
      userId: idOf(m),
      extraPermissions: m.extra ?? [],
      invitedById: idOf(chairperson),
      joinedAt: new Date(start + (i + 1) * 5 * 60 * 60 * 1000),
    })),
  });
  const memberships = await prisma.membership.findMany({ where: { eventId, userId: { not: idOf(chairperson) } } });
  await prisma.membershipRole.createMany({
    data: memberships.flatMap(({ id, userId }) =>
      COMMITTEE.find((m) => idOf(m) === userId)!.roles.map((name) => ({ membershipId: id, roleId: roleId(name), eventId })),
    ),
  });
  await prisma.invitation.createMany({
    data: ["+255700900021", "+255700900022"].map((phone) => ({
      eventId,
      phone,
      roleId: roleId("Committee"),
      // Nobody holds the token of these, so they can be seen but not used.
      tokenHash: `demo-${randomUUID()}`,
      invitedById: idOf(chairperson),
      expiresAt: new Date(now + 5 * 24 * 60 * 60 * 1000),
    })),
  });

  const collectors = COMMITTEE.flatMap((m) => Array<string>(m.collects ?? 0).fill(idOf(m)));
  const contributors = await prisma.contributor.createManyAndReturn({
    data: Array.from({ length: CONTRIBUTORS }, (_, i) => {
      const collectorId = chance(0.06) ? null : pick(collectors);
      return {
        eventId,
        name: personName(),
        phone: chance(0.08) ? null : `+2557001${String(i * 113).padStart(5, "0")}`,
        pledgeAmount: chance(0.1) ? 0 : pick([10, 20, 20, 30, 50, 50, 50, 100, 100, 100, 150, 200, 300, 500, 1000]) * 1000,
        collectorId,
        createdById: collectorId ?? idOf(treasurer),
        createdAt: since(start),
      };
    }),
    select: { id: true, name: true, phone: true, pledgeAmount: true, collectorId: true, createdAt: true },
  });

  const payments = contributors.flatMap((c) => {
    // Without a pledge, a few still give. The rest paid nothing, all of it, a bit extra, or in parts.
    const kind = random();
    const pledge = c.pledgeAmount;
    let amounts: number[] = [];
    if (pledge === 0) amounts = kind < 0.3 ? [pick([5, 10, 20]) * 1000] : [];
    else if (kind < 0.28) amounts = [pledge];
    else if (kind < 0.32) amounts = [pledge + 10_000];
    else if (kind < 0.62) amounts = Array<number>(between(1, 3)).fill(Math.round(pledge / 4 / 1000) * 1000);

    let from = c.createdAt.getTime();
    return amounts.map((amount) => {
      const createdAt = since(from);
      from = createdAt.getTime();
      const voided = chance(0.03);
      return {
        eventId,
        contributorId: c.id,
        amount,
        submissionId: randomUUID(),
        recordedById: idOf(chance(0.85) ? treasurer : chairperson),
        createdAt,
        voidedAt: voided ? since(from) : null,
        voidedById: voided ? idOf(treasurer) : null,
        voidReason: voided ? pick(["Wrong amount", "Recorded twice", "Wrong person"]) : null,
      };
    });
  });
  await prisma.payment.createMany({ data: payments });
  await markCompletingPayments(prisma, eventId);

  const linked = COMMITTEE.filter((m) => m.collects);
  const links = await prisma.pledgeLink.createManyAndReturn({
    data: linked.map((m) => ({ eventId, userId: idOf(m), code: generateLinkCode(), createdAt: new Date(start) })),
  });
  // Some pledged through a link themselves. Now and then someone changed their mind.
  await prisma.pledgeRequest.createMany({
    data: contributors.flatMap(({ id, name, phone, pledgeAmount, collectorId, createdAt }) => {
      const link = links.find((l) => l.userId === collectorId);
      if (!link || !phone || pledgeAmount === 0 || !chance(0.4)) return [];
      const sent = { eventId, linkId: link.id, contributorId: id, name, phone };
      const changed = chance(0.15);
      return [
        { ...sent, amount: changed ? pledgeAmount * 2 : pledgeAmount, createdAt },
        ...(changed ? [{ ...sent, amount: pledgeAmount, createdAt: since(createdAt.getTime()) }] : []),
      ];
    }),
  });

  // One paid in full, one over its plan, some partly paid, and some not yet.
  const items = await prisma.budgetItem.createManyAndReturn({
    data: BUDGET.map(({ name, planned }, i) => ({ eventId, name, planned, createdAt: new Date(start + i * 60_000) })),
  });
  await prisma.expense.createMany({
    data: BUDGET.flatMap(({ name, spent }) =>
      spent.map(([amount, note]) => ({
        eventId,
        itemId: items.find((item) => item.name === name)!.id,
        amount,
        note,
        submissionId: randomUUID(),
        recordedById: idOf(treasurer),
        createdAt: since(start),
      })),
    ),
  });

  console.log(`Created "${EVENT.name}": ${COMMITTEE.length} members, ${contributors.length} contributors, ${payments.length} payments.`);
  console.log("The accounts and their password are at the top of scripts/seed-demo.ts.");
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
