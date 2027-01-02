import { beforeEach, vi } from "vitest";
import { cookieJar, requestHeaders } from "./cookies";

// Only these need a running Next.js request, so only these are replaced.
// Sessions, tokens, redirects and queries stay real.
vi.mock("next/headers", async () => {
  const { cookieJar, requestHeaders } = await import("./cookies");
  return {
    headers: async () => requestHeaders,
    cookies: async () => ({
      get: (name: string) => (cookieJar.has(name) ? { name, value: cookieJar.get(name) } : undefined),
      set: (name: string, value: string) => void cookieJar.set(name, value),
      delete: (name: string) => void cookieJar.delete(name),
    }),
  };
});
// Tests always read the database: "use cache" does nothing here. What they can
// check is that every change clears the cache.
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), updateTag: vi.fn(), cacheTag: vi.fn(), cacheLife: vi.fn() }));

// Without a request there is no "after the answer", so it happens at once.
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: (work: () => unknown) => void work() }));

beforeEach(() => {
  cookieJar.clear();
  requestHeaders.delete("x-forwarded-for");
});
