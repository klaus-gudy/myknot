import { describe, expect, test } from "vitest";
import { prisma } from "@/lib/prisma";
import { assertTestDatabase, testDatabaseUrl } from "./setup/database-url";

const DEV = "postgresql://user:pass@localhost:5450/myknot?schema=public";

describe("test database guard", () => {
  test("refuses a database whose name does not end in _test", () => {
    expect(() => assertTestDatabase(DEV)).toThrow(/Refusing/);
    expect(() => testDatabaseUrl({ TEST_DATABASE_URL: DEV })).toThrow(/Refusing/);
    // The name counts, not text elsewhere in the URL.
    expect(() => assertTestDatabase(`${DEV}&application_name=x_test`)).toThrow(/Refusing/);
  });

  test("uses the development server with _test added to the name", () => {
    expect(testDatabaseUrl({ DATABASE_URL: DEV })).toBe(
      "postgresql://user:pass@localhost:5450/myknot_test?schema=public",
    );
  });

  test("the app is really connected to a test database", async () => {
    const [row] = await prisma.$queryRaw<{ name: string }[]>`SELECT current_database()::text AS name`;
    expect(row.name).toMatch(/_test$/);
  });
});
