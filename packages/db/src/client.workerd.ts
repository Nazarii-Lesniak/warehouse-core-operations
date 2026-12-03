import { Pool as NeonPool } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
import type { Database, DbClient, DbDriver } from "./client.types";
import * as schema from "./schema/index";

export type { Database, DbClient, DbDriver } from "./client.types";

/**
 * Cloudflare Workers (`workerd`) Drizzle PostgreSQL client backed exclusively by
 * `@neondatabase/serverless` WebSocket `Pool`, avoiding Node `pg` / TCP / FS imports.
 */
export function createDb(
  databaseUrl: string,
  driver: DbDriver = "neon-ws",
): DbClient {
  if (driver === "node") {
    throw new Error(
      'The "node" PostgreSQL driver is unavailable in the workerd runtime; use "neon-ws".',
    );
  }

  const pool = new NeonPool({ connectionString: databaseUrl });
  const db = drizzleNeon(pool, { schema }) as unknown as Database;
  return {
    db,
    close: async () => {
      await pool.end();
    },
  };
}
