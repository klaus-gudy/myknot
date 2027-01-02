import type { MessageLanguage, Prisma } from "@/lib/generated/prisma/client";
import { publicAddress } from "@/lib/messages/settings";
import { formatAmount } from "@/lib/money";
import { formatPhone } from "@/lib/phone";
import { findWorkingLink } from "@/lib/pledges";
import { prisma } from "@/lib/prisma";
import { balanceOf, shareOfGoal, sumPaid } from "@/lib/payments";
import { readPlaceholders } from "@/lib/messages/engine";
import { findVariable } from "@/lib/messages/variables";

// Finds the value of every variable for one person. Everything is read when the
// message is written, so it always tells how things are at that moment.

type Db = Prisma.TransactionClient;
const DAY = 24 * 60 * 60 * 1000;
const ZONE = "Africa/Dar_es_Salaam";
const LOCALE = { SW: "sw", EN: "en-GB" } as const;

/** A moment as "12 Juni 2027" or "12 June 2027". Days without a time are stored as midnight UTC. */
export function formatDate(moment: Date, language: MessageLanguage, timeZone = ZONE): string {
  return new Intl.DateTimeFormat(LOCALE[language], { timeZone, day: "numeric", month: "long", year: "numeric" }).format(moment);
}
const formatDay = (day: Date | null, language: MessageLanguage) => day && formatDate(day, language, "UTC");

const timeOfDay = new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, hour: "2-digit", minute: "2-digit" });

/** Today in Tanzania, as midnight UTC like the days in the database. */
export function today(now: Date): Date {
  const local = new Date(now.getTime() + 3 * 60 * 60 * 1000);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()));
}

/** "Neema 0713 222 333", or whichever of the two is known. */
const contactOf = ({ contactName, contactPhone }: { contactName: string | null; contactPhone: string | null }) =>
  [contactName, contactPhone && formatPhone(contactPhone)].filter(Boolean).join(" ") || null;

export const PERSON = {
  id: true,
  name: true,
  phone: true,
  email: true,
  pledgeAmount: true,
  collectorId: true,
  language: true,
  noRemindersAt: true,
  inactiveAt: true,
  group: { select: { name: true } },
  collector: { select: { id: true, name: true, phone: true } },
  payments: { select: { id: true, amount: true, voidedAt: true, createdAt: true } },
} satisfies Prisma.ContributorSelect;
export type Person = Prisma.ContributorGetPayload<{ select: typeof PERSON }>;

/** Whether any of these texts tells about the money of the whole event, or of one person. */
export function moneyIn(bodies: (string | null)[]) {
  const groups = bodies.flatMap((body) =>
    body ? readPlaceholders(body).placeholders.map((p) => findVariable(p.key)?.group) : [],
  );
  return {
    ofEvent: groups.includes("Fundraising progress"),
    ofPerson: groups.includes("Pledge") || groups.includes("Payment"),
  };
}

/** Reads what is the same for everyone in the event once, and returns what gives each person's values. */
export async function valueReader(eventId: string, { totals: needsTotals }: { totals: boolean }, now: Date, db: Db = prisma) {
  const event = await db.event.findUniqueOrThrow({
    where: { id: eventId },
    include: { owner: { select: { id: true, name: true, phone: true } } },
  });
  const people = needsTotals
    ? await db.contributor.findMany({
        where: { eventId },
        select: { pledgeAmount: true, payments: { select: { amount: true, voidedAt: true } } },
      })
    : [];
  const balances = people.map((p) => ({ pledged: p.pledgeAmount, paid: sumPaid(p.payments) }));
  const add = (amountOf: (b: (typeof balances)[number]) => number) => balances.reduce((sum, b) => sum + amountOf(b), 0);
  const collected = add((b) => b.paid);
  const totals = needsTotals
    ? {
        pledged: formatAmount(add((b) => b.pledged)),
        collected: formatAmount(collected),
        outstanding: formatAmount(add((b) => balanceOf(b.pledged, b.paid).owed)),
        share: event.target && `${shareOfGoal(collected, event.target)}%`,
        contributors: String(balances.filter((b) => b.pledged > 0 || b.paid > 0).length),
      }
    : null;

  const address = publicAddress();
  const links = new Map<string, Promise<string | null>>();
  const linkOf = (userId: string) => {
    if (!address) return null;
    let link = links.get(userId);
    if (!link) {
      link = (async () => {
        const own = await db.pledgeLink.findFirst({ where: { eventId, userId, offAt: null }, select: { code: true } });
        // Only a link that opens is worth sending.
        return own && (await findWorkingLink(own.code)) ? `${address}/p/${own.code}` : null;
      })();
      links.set(userId, link);
    }
    return link;
  };

  const daysLeft = event.contributionDeadline
    ? Math.round((event.contributionDeadline.getTime() - today(now).getTime()) / DAY)
    : null;

  const valuesOf = async (person: Person, paymentId: string | null, language: MessageLanguage) => {
    const sw = language === "SW";
    // Whoever nobody collects from is written to in the owner's name.
    const collector = person.collector ?? event.owner;
    const link = await linkOf(collector.id);
    const phone = formatPhone(collector.phone);
    const paid = sumPaid(person.payments);
    const { owed } = balanceOf(person.pledgeAmount, paid);
    const payment = person.payments.find((p) => p.id === paymentId);
    const pledged = person.pledgeAmount > 0 ? person.pledgeAmount : null;
    return {
      guest: person.name,
      guest_full_name: person.name,
      guest_phone: person.phone && formatPhone(person.phone),
      guest_email: person.email,
      contributor_group: person.group?.name,
      contributor_reference: null,
      preferred_language: sw ? "Kiswahili" : "English",

      wedding_name: event.name,
      bride_name: event.brideName,
      groom_name: event.groomName,
      wedding_date: formatDay(event.weddingDate, language),
      wedding_time: event.weddingTime,
      wedding_venue: event.venue,
      wedding_location: event.location,
      wedding_contact: contactOf(event),
      contribution_deadline: formatDay(event.contributionDeadline, language),
      committee_name: event.committeeName,
      organizer_name: event.owner.name ?? formatPhone(event.owner.phone),
      organizer_phone: formatPhone(event.owner.phone),

      pledged_amount: pledged && formatAmount(pledged),
      paid_amount: formatAmount(paid),
      outstanding_balance: formatAmount(owed),
      pledge_due_date: formatDay(event.contributionDeadline, language),
      pledge_status: !pledged
        ? null
        : owed === 0
          ? sw ? "imelipwa yote" : "paid"
          : paid > 0
            ? sw ? "imelipwa kiasi" : "partly paid"
            : sw ? "haijalipwa" : "not paid",
      pledge_reference: null,
      pledge_completion_percentage: pledged && `${Math.min(100, Math.floor((paid / pledged) * 100))}%`,
      total_contributions: formatAmount(paid),
      remaining_balance: formatAmount(owed),

      contribution_amount: payment ? formatAmount(payment.amount) : null,
      payment_date: payment ? formatDate(payment.createdAt, language) : null,
      payment_method: null,
      transaction_reference: null,
      payment_status: payment ? (payment.voidedAt ? (sw ? "imefutwa" : "voided") : sw ? "imepokelewa" : "received") : null,
      payment_reference: null,

      fundraising_target: event.target && formatAmount(event.target),
      total_amount_pledged: totals?.pledged,
      total_amount_collected: totals?.collected,
      total_outstanding: totals?.outstanding,
      progress_percentage: totals?.share,
      total_contributors: totals?.contributors,
      days_remaining: daysLeft !== null && daysLeft >= 0 ? String(daysLeft) : null,
      days_overdue: daysLeft !== null && daysLeft < 0 ? String(-daysLeft) : null,

      payment_instructions: event.paymentInstructions,
      payment_phone_number: event.paymentPhone,
      bank_account_details: event.bankDetails,
      payment_ways: event.paymentWays.join(", "),
      contribution_link: link,
      wedding_invitation_link: null,
      committee_contact: collector.name ? `${collector.name} ${phone}` : phone,
      how_to_pledge: link ? (sw ? `Ahidi hapa: ${link}` : `Pledge here: ${link}`) : sw ? `Nipigie: ${phone}` : `Call me: ${phone}`,
      collector_name: collector.name ?? phone,

      current_date: formatDate(now, language),
      current_time: timeOfDay.format(now),
      platform_name: "myknot",
    } as Record<string, string | null | undefined>;
  };
  return { event, valuesOf };
}

/** The variables that can't be filled in for anyone, because something under Wedding details is empty. */
export async function missingDetails(eventId: string): Promise<string[]> {
  const event = await prisma.event.findUniqueOrThrow({ where: { id: eventId } });
  const filled: Record<string, unknown> = {
    bride_name: event.brideName,
    groom_name: event.groomName,
    wedding_date: event.weddingDate,
    wedding_time: event.weddingTime,
    wedding_venue: event.venue,
    wedding_location: event.location,
    wedding_contact: contactOf(event),
    contribution_deadline: event.contributionDeadline,
    pledge_due_date: event.contributionDeadline,
    days_remaining: event.contributionDeadline,
    days_overdue: event.contributionDeadline,
    committee_name: event.committeeName,
    fundraising_target: event.target,
    progress_percentage: event.target,
    payment_instructions: event.paymentInstructions,
    payment_phone_number: event.paymentPhone,
    bank_account_details: event.bankDetails,
    payment_ways: event.paymentWays.join(", "),
  };
  return Object.keys(filled).filter((key) => !filled[key]);
}
