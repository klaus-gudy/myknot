// The search, page and page size of a long list, kept in the address so that
// refresh, back and sharing a link keep your place. Used on the server and in
// the browser.

export const PAGE_SIZES = [10, 20, 50, 100] as const;
const DEFAULT_PAGE_SIZE = PAGE_SIZES[0];
const MAX_SEARCH = 100;

export type ListParams = { search: string; page: number; pageSize: number };

/** Tidies what someone typed: single spaces, no control characters, a sensible length. */
export function cleanSearch(text: string): string {
  return text.replace(/[\s\p{Cc}]+/gu, " ").slice(0, MAX_SEARCH).trim();
}

/** Reads the list's settings from an address. Anything invalid becomes the default. */
export function readListParams(params: Record<string, string | string[] | undefined>): ListParams {
  const text = (name: string) => {
    const value = params[name];
    return typeof value === "string" ? value : "";
  };
  const pageSize = PAGE_SIZES.find((size) => String(size) === text("size")) ?? DEFAULT_PAGE_SIZE;
  const page = /^[1-9]\d{0,6}$/.test(text("page")) ? Number(text("page")) : 1;
  return { search: cleanSearch(text("q")), page, pageSize };
}

/** The address of a list with these settings. Defaults are left out. Settings `path` already has, like a tab, are kept. */
export function listHref(path: string, { search, page, pageSize }: ListParams): string {
  const [base, kept] = path.split("?");
  const query = new URLSearchParams(kept);
  if (search) query.set("q", search);
  if (page > 1) query.set("page", String(page));
  if (pageSize !== DEFAULT_PAGE_SIZE) query.set("size", String(pageSize));
  return query.size > 0 ? `${base}?${query}` : base;
}

/** The page numbers to offer: first, last and those around the current one. "gap" stands for skipped pages. */
export function pageNumbers(page: number, pageCount: number): (number | "gap")[] {
  const shown = [...new Set([1, page - 1, page, page + 1, pageCount])].filter((n) => n >= 1 && n <= pageCount);
  return shown.flatMap((n, i) => {
    const skipped = i === 0 ? 0 : n - shown[i - 1] - 1;
    // A gap of one page is shown as that page: the dots would take as much room.
    if (skipped === 1) return [n - 1, n];
    return skipped > 1 ? ["gap" as const, n] : [n];
  });
}
