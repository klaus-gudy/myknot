import "dotenv/config";

/**
 * Throws unless the URL names a database ending in "_test". Tests empty every
 * table, so nothing may connect or run migrations before this has passed.
 */
export function assertTestDatabase(url: string): string {
  const name = new URL(url).pathname.slice(1);
  if (!name.endsWith("_test")) {
    throw new Error(`Refusing to run tests against "${name}": the database name must end in "_test".`);
  }
  return url;
}

/**
 * The database tests run against: TEST_DATABASE_URL if set, otherwise the
 * development database's name with "_test" added, on the same server.
 */
export function testDatabaseUrl(env: Record<string, string | undefined> = process.env): string {
  if (env.TEST_DATABASE_URL) return assertTestDatabase(env.TEST_DATABASE_URL);
  if (!env.DATABASE_URL) throw new Error("DATABASE_URL is not set. Copy .env.example to .env first.");

  const url = new URL(env.DATABASE_URL);
  if (!url.pathname.endsWith("_test")) url.pathname += "_test";
  return assertTestDatabase(url.toString());
}
