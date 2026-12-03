import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type * as schema from "./schema/index";

export type DbDriver = "node" | "neon-ws";

export type Database = NodePgDatabase<typeof schema>;

export interface DbClient {
  readonly db: Database;
  readonly close: () => Promise<void>;
}
