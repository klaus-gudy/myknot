import { GuestSelection } from "@/components/contributors/guest-selection";

/** Stays while the list is paged, sorted and searched, and so do the chosen guests. */
export default function GuestsLayout({ children }: LayoutProps<"/e/[slug]/guests">) {
  return <GuestSelection>{children}</GuestSelection>;
}
