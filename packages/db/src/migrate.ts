import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";

export const MIGRATIONS_DIR = fileURLToPath(new URL("../migrations", import.meta.url));

/**
 * Applies pending migrations with drizzle-orm's migrator: the same journal and drizzle.__drizzle_migrations
 * history table that `drizzle-kit migrate` uses, so development and installed copies stay interchangeable.
 * Returns how many migrations are recorded afterwards.
 */
export async function runMigrations(databaseUrl: string, migrationsFolder = MIGRATIONS_DIR): Promise<number> {
  const client = postgres(databaseUrl, { max: 1, onnotice: () => undefined });
  try {
    await migrate(drizzle(client), { migrationsFolder });
    const [row] = await client`select count(*)::int as n from drizzle.__drizzle_migrations`;
    return (row as { n: number }).n;
  } finally {
    await client.end();
  }
}
