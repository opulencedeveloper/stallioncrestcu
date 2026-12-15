// The guard every test run passes before touching a database: Vitest only
// against a name ending in "_test", Playwright only "_walkthrough"
// (architecture.md §10). The development database, which holds the seeded
// demo money, can never be the target.
export function assertTestDatabase(name: string | undefined, suffix: "_test" | "_walkthrough") {
  if (!name || !name.endsWith(suffix)) {
    throw new Error(
      `Refusing to run: the database name must end in "${suffix}" (got "${name ?? ""}"). ` +
        "Set MONGODB_TEST_DB_NAME / MONGODB_WALKTHROUGH_DB_NAME in .env.local.",
    );
  }
}
