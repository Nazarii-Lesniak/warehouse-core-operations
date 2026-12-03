import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { createDb } from "./client";
import { migrateDatabase } from "./migrate";
import { seedDatabase, type SeedDataset } from "./seed";

const DEFAULT_DATABASE_URL =
  "postgresql://postgres:postgres@localhost:5432/wco";

/**
 * Resets disposable dev/CI PostgreSQL schemas, re-runs all Drizzle migrations,
 * and seeds the deterministic baseline dataset.
 */
export async function resetDatabase(databaseUrl: string): Promise<void> {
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
  const databaseUrl = process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL;
  resetDatabase(databaseUrl)
    .then(() => {
      console.log("Database reset, migrated, and seeded successfully.");
    })
    .catch((error: unknown) => {
      console.error("Failed to reset database:", error);
      process.exitCode = 1;
    });
}
