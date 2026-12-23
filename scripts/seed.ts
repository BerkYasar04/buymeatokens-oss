import { loadEnvConfig } from "@next/env";

// Fills a local database with demo creators and support, so a fresh checkout has pages to work on (docs/development.md).
//
//   npm run db:seed
//
// Touches: only the database in POSTGRES_URL, and only when it is local (see seedDatabaseUrl). Safe to run again:
// existing rows are left as they are. To start over, empty the database (docker compose down -v) and seed again.

async function main() {
  loadEnvConfig(process.cwd(), true);
  const { DEMO_CREATORS, seedDatabaseUrl, seedDemoData } = await import("../src/lib/demo-seed");
  const { hostname, pathname } = new URL(seedDatabaseUrl());
  console.log(`Database: ${hostname}${pathname}`);

  const { creators, supports, skipped } = await seedDemoData();
  console.log(`Added ${creators} demo creator(s) and ${supports} support record(s).`);
  for (const name of skipped) console.log(`Skipped ${name}: an account with that name already exists.`);
  console.log(
    `\nSign in with "Continue without GitHub" as one of: ${DEMO_CREATORS.map((c) => c.name).join(", ")}.` +
      `\nPages: ${DEMO_CREATORS.map((c) => `/${c.name}`).join(", ")}`,
  );
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
