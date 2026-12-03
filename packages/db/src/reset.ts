import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { createDb } from "./client";
import { DEFAULT_LOCAL_DATABASE_URL, loadWorkspaceEnv } from "./env";
import { migrateDatabase } from "./migrate";
import { seedDatabase, type SeedDataset } from "./seed";

const DISPOSABLE_RESET_HOSTNAMES = new Set([
  "localhost",
  "127.0.0.1",
  "::1",
  "postgres",
  "wco-postgres",
]);

/**
 * Validates that destructive schema reset is permitted against the target database URL.
 */
export function assertDisposableDatabaseResetTarget(databaseUrl: string): void {
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "Refusing destructive database reset when NODE_ENV is production.",
    );
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(databaseUrl);
  } catch {
    throw new Error("Refusing database reset: invalid DATABASE_URL.");
  }

  const normalizedHostname = parsedUrl.hostname
    .replace(/^\[|\]$/g, "")
    .toLowerCase();
  const hasHostQueryOverride = Array.from(parsedUrl.searchParams.keys()).some(
    (key) => {
      const normalizedKey = key.toLowerCase();
      return normalizedKey === "host" || normalizedKey === "hostaddr";
    },
  );

  if (
    (hasHostQueryOverride ||
      !DISPOSABLE_RESET_HOSTNAMES.has(normalizedHostname)) &&
    process.env.WCO_ALLOW_DESTRUCTIVE_DB_RESET !== "true"
  ) {
    throw new Error(
      `Refusing destructive database reset on non-local host "${parsedUrl.hostname}"${hasHostQueryOverride ? " (query host override)" : ""}. Set WCO_ALLOW_DESTRUCTIVE_DB_RESET=true to override.`,
    );
  }
}

/**
 * Resets disposable dev/CI PostgreSQL schemas, re-runs all Drizzle migrations,
 * and seeds the deterministic baseline dataset.
 */
export async function resetDatabase(databaseUrl: string): Promise<void> {
  assertDisposableDatabaseResetTarget(databaseUrl);

  const { db, close } = createDb(databaseUrl, "node");
  try {
    await db.execute(sql`DROP SCHEMA IF EXISTS public CASCADE`);
    await db.execute(sql`DROP SCHEMA IF EXISTS drizzle CASCADE`);
    await db.execute(sql`CREATE SCHEMA public`);
  } finally {
    await close();
  }

  await migrateDatabase(databaseUrl);

  const seedJsonUrl = new URL("../../../data/seed.json", import.meta.url);
  const seedData = JSON.parse(
    readFileSync(fileURLToPath(seedJsonUrl), "utf8"),
  ) as SeedDataset;

  const seededClient = createDb(databaseUrl, "node");
  try {
    await seedDatabase(seededClient.db, seedData);
  } finally {
    await seededClient.close();
  }
}

const isMainModule =
  typeof process.argv[1] === "string" &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  loadWorkspaceEnv();
  const databaseUrl = process.env.DATABASE_URL ?? DEFAULT_LOCAL_DATABASE_URL;
  resetDatabase(databaseUrl)
    .then(() => {
      console.log("Database reset, migrated, and seeded successfully.");
    })
    .catch((error: unknown) => {
      console.error("Failed to reset database:", error);
      process.exitCode = 1;
    });
}
