import { beforeEach, vi } from "vitest";
import { cookieJar } from "./cookies";

// Only these two need a running Next.js request, so only these are replaced.
// Sessions, tokens, redirects and queries stay real.
vi.mock("next/headers", async () => {
  const { cookieJar } = await import("./cookies");
  return {
    cookies: async () => ({
      get: (name: string) => (cookieJar.has(name) ? { name, value: cookieJar.get(name) } : undefined),
      set: (name: string, value: string) => void cookieJar.set(name, value),
      delete: (name: string) => void cookieJar.delete(name),
    }),
  };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

beforeEach(() => cookieJar.clear());
