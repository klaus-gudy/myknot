import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Going back to a page seen in the last 30 seconds shows it at once. A change
  // made in the same browser still shows right away.
  experimental: { staleTimes: { dynamic: 30 } },
  // `next dev` prints addresses and action arguments in the terminal. Invite
  // tokens appear in both, and tokens must never be logged.
  logging: {
    serverFunctions: false,
    incomingRequests: { ignore: [/^\/invite\//, /[?&]invite=/] },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
