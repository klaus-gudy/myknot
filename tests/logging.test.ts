import { expect, test } from "vitest";
import { ignoreLoggingIncomingRequests } from "next/dist/server/dev/log-requests";
import { generateToken } from "@/lib/auth/tokens";
import nextConfig from "../next.config";

type Args = Parameters<typeof ignoreLoggingIncomingRequests>;

/** Asks Next.js itself whether `next dev` would leave this address out of the terminal. */
const isHidden = (url: string) => ignoreLoggingIncomingRequests({ url } as Args[0], nextConfig.logging as Args[1]);

test("the development server never prints invite tokens", () => {
  const token = generateToken();
  for (const url of [`/invite/${token}`, `/login?invite=${token}`, `/signup?a=1&invite=${token}`, `/forgot?invite=${token}`]) {
    expect(isHidden(url), url.replace(token, "<token>")).toBe(true);
  }
  // Arguments of actions such as acceptInvitation(token).
  expect(nextConfig.logging).toMatchObject({ serverFunctions: false });
});

test("other requests are still printed", () => {
  for (const url of ["/", "/login", "/e/our-wedding-1a2b3c/committee"]) expect(isHidden(url)).toBe(false);
});
