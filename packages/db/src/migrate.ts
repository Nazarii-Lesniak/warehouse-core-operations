import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { createDb } from "./client";
import { DEFAULT_LOCAL_DATABASE_URL, loadWorkspaceEnv } from "./env";

const DEFAULT_MIGRATIONS_FOLDER = fileURLToPath(
  new URL("../drizzle", import.meta.url),
);

/**
 * Applies all pending SQL migrations from `packages/db/drizzle` against the target database.
 */
export async function migrateDatabase(
  databaseUrl: string,
  migrationsFolder: string = DEFAULT_MIGRATIONS_FOLDER,
): Promise<void> {
  const { db, close } = createDb(databaseUrl, "node");
  try {
    await migrate(db, { migrationsFolder });
  } finally {
    await close();
  }
}

const isMainModule =
  typeof process.argv[1] === "string" &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  loadWorkspaceEnv();
  const databaseUrl = process.env.DATABASE_URL ?? DEFAULT_LOCAL_DATABASE_URL;
  migrateDatabase(databaseUrl)
    .then(() => {
      console.log("Database migrations applied successfully.");
    })
    .catch((error: unknown) => {
      console.error("Failed to apply database migrations:", error);
      process.exitCode = 1;
    });
}
