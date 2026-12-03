import { Pool as NeonPool } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
import { drizzle as drizzleNode } from "drizzle-orm/node-postgres";
import { Pool as PgPool } from "pg";
import type { Database, DbClient, DbDriver } from "./client.types";
import * as schema from "./schema/index";

export type { Database, DbClient, DbDriver } from "./client.types";

/**
 * Creates a Drizzle PostgreSQL client backed by either standard `pg` (`node`)
 * for local/Docker/CI or `@neondatabase/serverless` WebSocket `Pool` (`neon-ws`)
 * for Cloudflare Workers transactions.
 */
export function createDb(
  databaseUrl: string,
  driver: DbDriver = "node",
): DbClient {
  if (driver === "neon-ws") {
    const pool = new NeonPool({ connectionString: databaseUrl });
    const db = drizzleNeon(pool, { schema }) as unknown as Database;
    return {
      db,
      close: async () => {
        await pool.end();
      },
    };
  }

  const pool = new PgPool({ connectionString: databaseUrl });
  pool.on("error", (error) => {
    console.error("Unexpected idle PostgreSQL client error:", error);
  });
  const db = drizzleNode(pool, { schema });
  return {
    db,
    close: async () => {
      await pool.end();
    },
  };
}
