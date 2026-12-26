import { execFileSync } from "node:child_process";
import { testDatabaseUrl } from "./database-url";

/** Runs once before all tests: creates the test database if needed and migrates it. */
export default function setup() {
  execFileSync("npx", ["prisma", "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: testDatabaseUrl(), PRISMA_HIDE_UPDATE_MESSAGE: "1" },
    stdio: ["ignore", "ignore", "inherit"],
  });
}
