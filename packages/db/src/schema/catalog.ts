import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { organizations } from "./workspace";

export type ItemStatus = "draft" | "active" | "archived";

export const items = pgTable(
  "items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    sku: text("sku").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    priceCents: integer("price_cents").notNull().default(0),
    specifications: jsonb("specifications")
      .$type<Record<string, string>>()
      .notNull()
      .default({}),
    widthMillimeters: numeric("width_millimeters", {
      precision: 10,
      scale: 2,
      mode: "number",
    }),
    heightMillimeters: numeric("height_millimeters", {
      precision: 10,
      scale: 2,
      mode: "number",
    }),
    lengthMillimeters: numeric("length_millimeters", {
      precision: 10,
      scale: 2,
      mode: "number",
    }),
    weightGrams: numeric("weight_grams", {
      precision: 12,
      scale: 2,
      mode: "number",
    }),
    photoUrl: text("photo_url"),
    status: text("status").$type<ItemStatus>().notNull().default("draft"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("items_organization_id_id_uniq").on(table.organizationId, table.id),
    uniqueIndex("items_organization_sku_uidx").on(
      table.organizationId,
      table.sku,
    ),
    index("items_name_trgm_idx").using("gin", table.name.op("gin_trgm_ops")),
    index("items_sku_trgm_idx").using("gin", table.sku.op("gin_trgm_ops")),
    check("items_price_cents_check", sql`${table.priceCents} >= 0`),
    check(
      "items_width_millimeters_check",
      sql`${table.widthMillimeters} IS NULL OR (${table.widthMillimeters} <> 'NaN'::numeric AND ${table.widthMillimeters} >= 0.01)`,
    ),
    check(
      "items_height_millimeters_check",
      sql`${table.heightMillimeters} IS NULL OR (${table.heightMillimeters} <> 'NaN'::numeric AND ${table.heightMillimeters} >= 0.01)`,
    ),
    check(
      "items_length_millimeters_check",
      sql`${table.lengthMillimeters} IS NULL OR (${table.lengthMillimeters} <> 'NaN'::numeric AND ${table.lengthMillimeters} >= 0.01)`,
    ),
    check(
      "items_weight_grams_check",
      sql`${table.weightGrams} IS NULL OR (${table.weightGrams} <> 'NaN'::numeric AND ${table.weightGrams} >= 0.01)`,
    ),
    check(
      "items_status_check",
      sql`${table.status} IN ('draft', 'active', 'archived')`,
    ),
    check(
      "items_active_fields_check",
      sql`${table.status} <> 'active' OR (${table.widthMillimeters} IS NOT NULL AND ${table.heightMillimeters} IS NOT NULL AND ${table.lengthMillimeters} IS NOT NULL AND ${table.weightGrams} IS NOT NULL AND ${table.photoUrl} IS NOT NULL AND ${table.photoUrl} ~ '\\S')`,
    ),
  ],
);

export const itemBarcodes = pgTable(
  "item_barcodes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    barcode: text("barcode").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "item_barcodes_org_item_fk",
      columns: [table.organizationId, table.itemId],
      foreignColumns: [items.organizationId, items.id],
    }).onDelete("cascade"),
    uniqueIndex("item_barcodes_organization_barcode_uidx").on(
      table.organizationId,
      table.barcode,
    ),
    index("item_barcodes_item_id_idx").on(table.itemId),
  ],
);

export const customers = pgTable(
  "customers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    externalCode: text("external_code"),
    name: text("name").notNull(),
    phone: text("phone").notNull(),
    address: text("address").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("customers_organization_external_code_uidx").on(
      table.organizationId,
      table.externalCode,
    ),
    index("customers_organization_id_idx").on(table.organizationId),
  ],
);
