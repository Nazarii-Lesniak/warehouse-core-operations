import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { organizations } from "./workspace";

export type WarehouseStatus = "active" | "inactive";
export type ZoneType =
  | "receiving"
  | "labeling"
  | "storage"
  | "packing"
  | "consolidation";
export type LocationKind = "bin" | "drop" | "container";
export type LocationStatus = "active" | "blocked" | "inactive";

export const warehouses = pgTable(
  "warehouses",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    status: text("status")
      .$type<WarehouseStatus>()
      .notNull()
      .default("active"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("warehouses_organization_id_id_uniq").on(
      table.organizationId,
      table.id,
    ),
    uniqueIndex("warehouses_organization_code_uidx").on(
      table.organizationId,
      table.code,
    ),
    check(
      "warehouses_status_check",
      sql`${table.status} IN ('active', 'inactive')`,
    ),
  ],
);

export const zones = pgTable(
  "zones",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    type: text("type").$type<ZoneType>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "zones_org_warehouse_fk",
      columns: [table.organizationId, table.warehouseId],
      foreignColumns: [warehouses.organizationId, warehouses.id],
    }).onDelete("cascade"),
    unique("zones_organization_warehouse_id_uniq").on(
      table.organizationId,
      table.warehouseId,
      table.id,
    ),
    uniqueIndex("zones_warehouse_code_uidx").on(table.warehouseId, table.code),
    index("zones_organization_id_idx").on(table.organizationId),
    check(
      "zones_type_check",
      sql`${table.type} IN ('receiving', 'labeling', 'storage', 'packing', 'consolidation')`,
    ),
  ],
);

export const locations = pgTable(
  "locations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    zoneId: uuid("zone_id")
      .notNull()
      .references(() => zones.id, { onDelete: "restrict" }),
    code: text("code").notNull(),
    kind: text("kind").$type<LocationKind>().notNull(),
    status: text("status").$type<LocationStatus>().notNull().default("active"),
    isDefaultReceiving: boolean("is_default_receiving")
      .notNull()
      .default(false),
    maximumWeightGrams: numeric("maximum_weight_grams", {
      precision: 12,
      scale: 2,
      mode: "number",
    }),
    maximumVolumeCubicMillimeters: numeric("maximum_volume_cubic_millimeters", {
      precision: 14,
      scale: 2,
      mode: "number",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "locations_org_warehouse_fk",
      columns: [table.organizationId, table.warehouseId],
      foreignColumns: [warehouses.organizationId, warehouses.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "locations_scope_zone_fk",
      columns: [table.organizationId, table.warehouseId, table.zoneId],
      foreignColumns: [zones.organizationId, zones.warehouseId, zones.id],
    }).onDelete("restrict"),
    unique("locations_organization_warehouse_id_uniq").on(
      table.organizationId,
      table.warehouseId,
      table.id,
    ),
    uniqueIndex("locations_warehouse_code_uidx").on(
      table.warehouseId,
      table.code,
    ),
    index("locations_zone_id_idx").on(table.zoneId),
    index("locations_code_trgm_idx").using(
      "gin",
      table.code.op("gin_trgm_ops"),
    ),
    check(
      "locations_kind_check",
      sql`${table.kind} IN ('bin', 'drop', 'container')`,
    ),
    check(
      "locations_status_check",
      sql`${table.status} IN ('active', 'blocked', 'inactive')`,
    ),
    check(
      "locations_maximum_weight_grams_check",
      sql`${table.maximumWeightGrams} IS NULL OR (${table.maximumWeightGrams} <> 'NaN'::numeric AND ${table.maximumWeightGrams} >= 0.01)`,
    ),
    check(
      "locations_maximum_volume_cubic_millimeters_check",
      sql`${table.maximumVolumeCubicMillimeters} IS NULL OR (${table.maximumVolumeCubicMillimeters} <> 'NaN'::numeric AND ${table.maximumVolumeCubicMillimeters} >= 0.01)`,
    ),
  ],
);

export const warehouseSettings = pgTable(
  "warehouse_settings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" })
      .unique(),
    pickLimitUnits: integer("pick_limit_units").notNull().default(15),
    pickLimitWeightGrams: integer("pick_limit_weight_grams")
      .notNull()
      .default(10000),
    pickLimitVolumeCubicCentimeters: integer(
      "pick_limit_volume_cubic_centimeters",
    )
      .notNull()
      .default(500000),
    anomalyThresholdPercentage: integer("anomaly_threshold_percentage")
      .notNull()
      .default(200),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "warehouse_settings_org_warehouse_fk",
      columns: [table.organizationId, table.warehouseId],
      foreignColumns: [warehouses.organizationId, warehouses.id],
    }).onDelete("cascade"),
    check(
      "warehouse_settings_pick_limit_units_check",
      sql`${table.pickLimitUnits} > 0`,
    ),
    check(
      "warehouse_settings_pick_limit_weight_grams_check",
      sql`${table.pickLimitWeightGrams} > 0`,
    ),
    check(
      "warehouse_settings_pick_limit_volume_check",
      sql`${table.pickLimitVolumeCubicCentimeters} > 0`,
    ),
    check(
      "warehouse_settings_anomaly_threshold_check",
      sql`${table.anomalyThresholdPercentage} > 0`,
    ),
  ],
);
