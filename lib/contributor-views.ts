import { can } from "@/lib/permissions";

// The tabs of the contributors page, for members who see everyone. Kept in the
// address, like the list's other settings.

type Member = Parameters<typeof can>[0];
export type ContributorTab = "mine" | "everyone" | "members";
/** `member` narrows the "everyone" tab to one member's people, or to NOT_ASSIGNED. */
export type ContributorView = { tab: ContributorTab; member?: string };

export const NOT_ASSIGNED = "none";

const TITLES: Record<ContributorTab, string> = { mine: "My people", everyone: "Everyone", members: "By member" };

/** The tabs this member has. The first is the one the page opens on. */
function tabsFor(me: Member): ContributorTab[] {
  return can(me, "contributions.collect") ? ["mine", "everyone", "members"] : ["everyone", "members"];
}

export function readContributorView(
  params: Record<string, string | string[] | undefined>,
  me: Member,
): ContributorView {
  const tabs = tabsFor(me);
  const tab = tabs.find((name) => name === params.view) ?? tabs[0];
  const { member } = params;
  return tab === "everyone" && typeof member === "string" && member ? { tab, member } : { tab };
}

/** The address of a tab. Always names the tab, because which one opens first differs per member. */
export function contributorViewHref(path: string, { tab, member }: ContributorView): string {
  return `${path}?${new URLSearchParams({ view: tab, ...(member && { member }) })}`;
}

export function contributorTabs(path: string, me: Member) {
  return tabsFor(me).map((tab) => ({ value: tab, title: TITLES[tab], href: contributorViewHref(path, { tab }) }));
}
