import { Pool as NeonPool } from "@neondatabase/serverless";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
import { drizzle as drizzleNode, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool as PgPool } from "pg";
import * as schema from "./schema/index";

export type DbDriver = "node" | "neon-ws";

export type Database = NodePgDatabase<typeof schema>;

export interface DbClient {
  readonly db: Database;
  readonly close: () => Promise<void>;
}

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
  const db = drizzleNode(pool, { schema });
  return {
    db,
    close: async () => {
      await pool.end();
    },
  };
}
