import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { testDatabaseUrl } from "./tests/setup/database-url";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)).replace(/\/$/, "") } },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // Replaces the development DATABASE_URL before any app code loads.
    env: { DATABASE_URL: testDatabaseUrl(), SMS_PROVIDER: "pretend", APP_URL: "" },
    globalSetup: "./tests/setup/global.ts",
    setupFiles: ["./tests/setup/next.ts", "./tests/setup/reset.ts"],
    // Test files share one database, so they run one at a time.
    fileParallelism: false,
  },
});
