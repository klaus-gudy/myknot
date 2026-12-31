import { DetailsForm } from "@/components/event/details-form";
import { requireView } from "@/lib/event-context";
import { amountInputValue } from "@/lib/money";
import { formatPhone } from "@/lib/phone";
import { prisma } from "@/lib/prisma";

// The page before stays until this one is ready: see components/event/page-area.tsx.
export const instant = false;

export default async function DetailsPage({ params }: PageProps<"/e/[slug]/details">) {
  const { slug } = await params;
  const { event } = await requireView(slug, "manage_event");
  const e = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
  const day = (date: Date | null) => date?.toISOString().slice(0, 10) ?? "";
  return (
    <DetailsForm
      slug={event.slug}
      initial={{
        brideName: e.brideName ?? "",
        groomName: e.groomName ?? "",
        weddingDate: day(e.weddingDate),
        weddingTime: e.weddingTime ?? "",
        venue: e.venue ?? "",
        committeeName: e.committeeName ?? "",
        contributionDeadline: day(e.contributionDeadline),
        target: amountInputValue(e.target ?? 0),
        paymentInstructions: e.paymentInstructions ?? "",
        paymentPhone: e.paymentPhone ?? "",
        bankDetails: e.bankDetails ?? "",
        language: e.language,
        location: e.location ?? "",
        description: e.description ?? "",
        contactName: e.contactName ?? "",
        contactPhone: e.contactPhone ? formatPhone(e.contactPhone) : "",
        paymentWays: e.paymentWays.join(", "),
        status: e.status,
      }}
    />
  );
}
