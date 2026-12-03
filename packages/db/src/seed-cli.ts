import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createDb } from "./client";
import { seedDatabase, type SeedDataset } from "./seed";

const DEFAULT_DATABASE_URL =
  "postgresql://postgres:postgres@localhost:5432/wco";

async function runSeedCli(): Promise<void> {
  const seedJsonUrl = new URL("../../../data/seed.json", import.meta.url);
  const seedData = JSON.parse(
    readFileSync(fileURLToPath(seedJsonUrl), "utf8"),
  ) as SeedDataset;

  const databaseUrl = process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL;
  const { db, close } = createDb(databaseUrl, "node");
  try {
    const result = await seedDatabase(db, seedData);
    console.log(
      `Database seeded successfully (organizationId=${result.organizationId}, warehouseId=${result.warehouseId}).`,
    );
  } finally {
    await close();
  }
}

runSeedCli().catch((error: unknown) => {
  console.error("Failed to seed database:", error);
  process.exitCode = 1;
});
