import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { items } from "./catalog";
import { locations, warehouses } from "./warehouse";
import { organizations, users } from "./workspace";

export const STOCK_MOVEMENT_TYPES = [
  "receive",
  "putaway",
  "transfer",
  "pick",
  "drop",
  "pack",
  "ship",
  "write_off",
  "adjustment",
] as const;

export type StockMovementType = (typeof STOCK_MOVEMENT_TYPES)[number];

export const stockMovements = pgTable(
  "stock_movements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "restrict" }),
    fromLocationId: uuid("from_location_id").references(() => locations.id, {
      onDelete: "restrict",
    }),
    toLocationId: uuid("to_location_id").references(() => locations.id, {
      onDelete: "restrict",
    }),
    quantity: integer("quantity").notNull(),
    type: text("type").$type<StockMovementType>().notNull(),
    actorUserId: text("actor_user_id").references(() => users.id, {
      onDelete: "restrict",
    }),
    taskId: uuid("task_id"),
    reason: text("reason"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "stock_movements_org_item_fk",
      columns: [table.organizationId, table.itemId],
      foreignColumns: [items.organizationId, items.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "stock_movements_scope_from_location_fk",
      columns: [table.organizationId, table.warehouseId, table.fromLocationId],
      foreignColumns: [
        locations.organizationId,
        locations.warehouseId,
        locations.id,
      ],
    }).onDelete("restrict"),
    foreignKey({
      name: "stock_movements_scope_to_location_fk",
      columns: [table.organizationId, table.warehouseId, table.toLocationId],
      foreignColumns: [
        locations.organizationId,
        locations.warehouseId,
        locations.id,
      ],
    }).onDelete("restrict"),
    index("stock_movements_warehouse_item_created_idx").on(
      table.warehouseId,
      table.itemId,
      table.createdAt,
    ),
    index("stock_movements_from_location_idx").on(table.fromLocationId),
    index("stock_movements_to_location_idx").on(table.toLocationId),
    check("stock_movements_quantity_check", sql`${table.quantity} > 0`),
    check(
      "stock_movements_type_check",
      sql`${table.type} IN ('receive', 'putaway', 'transfer', 'pick', 'drop', 'pack', 'ship', 'write_off', 'adjustment')`,
    ),
    check(
      "stock_movements_location_presence_check",
      sql`${table.fromLocationId} IS NOT NULL OR ${table.toLocationId} IS NOT NULL`,
    ),
  ],
);

export const stockLevels = pgTable(
  "stock_levels",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "restrict" }),
    locationId: uuid("location_id")
      .notNull()
      .references(() => locations.id, { onDelete: "restrict" }),
    onHandQuantity: integer("on_hand_quantity").notNull().default(0),
    reservedQuantity: integer("reserved_quantity").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "stock_levels_org_item_fk",
      columns: [table.organizationId, table.itemId],
      foreignColumns: [items.organizationId, items.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "stock_levels_scope_location_fk",
      columns: [table.organizationId, table.warehouseId, table.locationId],
      foreignColumns: [
        locations.organizationId,
        locations.warehouseId,
        locations.id,
      ],
    }).onDelete("restrict"),
    uniqueIndex("stock_levels_item_location_uidx").on(
      table.itemId,
      table.locationId,
    ),
    index("stock_levels_warehouse_item_idx").on(
      table.warehouseId,
      table.itemId,
    ),
    check(
      "stock_levels_on_hand_quantity_check",
      sql`${table.onHandQuantity} >= 0`,
    ),
    check(
      "stock_levels_reserved_quantity_check",
      sql`${table.reservedQuantity} >= 0`,
    ),
    check(
      "stock_levels_reserved_within_on_hand_check",
      sql`${table.reservedQuantity} <= ${table.onHandQuantity}`,
    ),
  ],
);
