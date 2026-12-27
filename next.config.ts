import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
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
