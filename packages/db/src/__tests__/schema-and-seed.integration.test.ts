import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createDb,
  customers,
  itemBarcodes,
  items,
  locations,
  memberRoles,
  members,
  organizations,
  roles,
  seedDatabase,
  stockLevels,
  stockMovements,
  warehouses,
  zones,
  type Database,
  type SeedDataset,
} from "../index";
import { migrateDatabase } from "../migrate";

const DATABASE_URL =
  process.env.DATABASE_URL ??
  "postgresql://postgres:postgres@localhost:5432/wco";

const seedDataPath = resolve(import.meta.dirname, "../../../../data/seed.json");
const seedData = JSON.parse(readFileSync(seedDataPath, "utf8")) as SeedDataset;

function getPostgresErrorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) {
    return undefined;
  }
  if ("code" in error && typeof error.code === "string") {
    return error.code;
  }
  if ("cause" in error) {
    return getPostgresErrorCode(error.cause);
  }
  return undefined;
}

describe("schema, migrations, constraints, and deterministic seed", () => {
  let db: Database;
  let close: () => Promise<void>;
  let seededIds: { organizationId: string; warehouseId: string };

  beforeAll(async () => {
    await migrateDatabase(DATABASE_URL);
    const client = createDb(DATABASE_URL, "node");
    db = client.db;
    close = client.close;

    await seedDatabase(db, seedData);
    seededIds = await seedDatabase(db, seedData);
  });

  afterAll(async () => {
    if (close) {
      await close();
    }
  });

  it("enables the pg_trgm extension", async () => {
    const result = await db.execute<{ extname: string }>(
      sql`SELECT extname FROM pg_extension WHERE extname = 'pg_trgm'`,
    );

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]?.extname).toBe("pg_trgm");
  });

  it("contains zero abbreviated qty or desc columns in the public schema", async () => {
    const qtyResult = await db.execute<{ column_name: string }>(
      sql`SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND column_name ~ '(^|_)qty($|_)'`,
    );
    expect(qtyResult.rows).toHaveLength(0);

    const descResult = await db.execute<{ column_name: string }>(
      sql`SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND column_name ~ '(^|_)desc($|_)'`,
    );
    expect(descResult.rows).toHaveLength(0);
  });

  it("provisions pg_trgm GIN indexes on items(name, sku) and locations(code)", async () => {
    const result = await db.execute<{ indexname: string }>(sql`
      SELECT indexname
      FROM pg_indexes
      WHERE schemaname = 'public'
        AND indexdef ILIKE '%USING gin%'
        AND indexdef ILIKE '%gin_trgm_ops%'
    `);

    const indexNames = result.rows.map((row) => row.indexname);
    expect(indexNames).toEqual(
      expect.arrayContaining([
        "items_name_trgm_idx",
        "items_sku_trgm_idx",
        "locations_code_trgm_idx",
      ]),
    );
  });

  it("seeds exact counts idempotently across repeated runs", async () => {
    const orgRows = await db
      .select()
      .from(organizations)
      .where(eq(organizations.id, seededIds.organizationId));
    expect(orgRows).toHaveLength(1);
    expect(orgRows[0]?.slug).toBe(seedData.organization.slug);

    const roleRows = await db
      .select()
      .from(roles)
      .where(eq(roles.organizationId, seededIds.organizationId));
    expect(roleRows).toHaveLength(6);
    expect(roleRows.every((role) => role.isPreset)).toBe(true);

    const memberRows = await db
      .select()
      .from(members)
      .where(eq(members.organizationId, seededIds.organizationId));
    expect(memberRows).toHaveLength(seedData.members.length);

    const memberRoleRows = await db
      .select()
      .from(memberRoles)
      .where(eq(memberRoles.organizationId, seededIds.organizationId));
    expect(memberRoleRows).toHaveLength(seedData.members.length);

    const warehouseRows = await db
      .select()
      .from(warehouses)
      .where(eq(warehouses.organizationId, seededIds.organizationId));
    expect(warehouseRows).toHaveLength(seedData.warehouses.length);

    const zoneRows = await db
      .select()
      .from(zones)
      .where(eq(zones.warehouseId, seededIds.warehouseId));
    expect(zoneRows).toHaveLength(seedData.zones.length);

    const locationRows = await db
      .select()
      .from(locations)
      .where(eq(locations.warehouseId, seededIds.warehouseId));
    expect(locationRows).toHaveLength(seedData.locations.length);

    const itemRows = await db
      .select()
      .from(items)
      .where(eq(items.organizationId, seededIds.organizationId));
    expect(itemRows).toHaveLength(seedData.items.length);

    const activeItems = itemRows.filter((item) => item.status === "active");
    const draftItems = itemRows.filter((item) => item.status === "draft");
    expect(activeItems).toHaveLength(4);
    expect(draftItems).toHaveLength(2);

    const expectedBarcodesCount = seedData.items.reduce(
      (sum, item) => sum + item.barcodes.length,
      0,
    );
    const barcodeRows = await db
      .select()
      .from(itemBarcodes)
      .where(eq(itemBarcodes.organizationId, seededIds.organizationId));
    expect(barcodeRows).toHaveLength(expectedBarcodesCount);

    const customerRows = await db
      .select()
      .from(customers)
      .where(eq(customers.organizationId, seededIds.organizationId));
    expect(customerRows).toHaveLength(seedData.customers.length);

    const movementRows = await db
      .select()
      .from(stockMovements)
      .where(eq(stockMovements.warehouseId, seededIds.warehouseId));
    expect(movementRows).toHaveLength(seedData.initialMovements.length);
  });

  it("matches stock_levels.on_hand_quantity to incoming minus outgoing movement ledger per (item_id, location_id)", async () => {
    const ledgerResult = await db.execute<{
      item_id: string;
      location_id: string;
      net_quantity: string;
    }>(sql`
      SELECT
        item_id,
        location_id,
        SUM(delta)::text AS net_quantity
      FROM (
        SELECT item_id, to_location_id AS location_id, quantity AS delta
        FROM stock_movements
        WHERE warehouse_id = ${seededIds.warehouseId}
          AND to_location_id IS NOT NULL
        UNION ALL
        SELECT item_id, from_location_id AS location_id, -quantity AS delta
        FROM stock_movements
        WHERE warehouse_id = ${seededIds.warehouseId}
          AND from_location_id IS NOT NULL
      ) ledger
      GROUP BY item_id, location_id
      HAVING SUM(delta) <> 0
    `);

    const levelRows = await db
      .select()
      .from(stockLevels)
      .where(eq(stockLevels.warehouseId, seededIds.warehouseId));

    const expectedByPair = new Map<string, number>();
    for (const row of ledgerResult.rows) {
      expectedByPair.set(
        `${row.item_id}:${row.location_id}`,
        Number(row.net_quantity),
      );
    }

    const nonZeroLevels = levelRows.filter((row) => row.onHandQuantity !== 0);
    expect(nonZeroLevels).toHaveLength(expectedByPair.size);

    for (const level of levelRows) {
      const expected =
        expectedByPair.get(`${level.itemId}:${level.locationId}`) ?? 0;
      expect(level.onHandQuantity).toBe(expected);
      expect(level.reservedQuantity).toBe(0);
    }
  });

  it("enforces PostgreSQL CHECK constraints on stock_levels and stock_movements", async () => {
    const [existingLevel] = await db
      .select()
      .from(stockLevels)
      .where(eq(stockLevels.warehouseId, seededIds.warehouseId))
      .limit(1);

    expect(existingLevel).toBeDefined();
    if (!existingLevel) {
      throw new Error("Expected at least one seeded stock_levels row");
    }

    let negativeOnHandCode: string | undefined;
    try {
      await db.execute(
        sql`UPDATE stock_levels SET on_hand_quantity = -1 WHERE id = ${existingLevel.id}`,
      );
    } catch (error) {
      negativeOnHandCode = getPostgresErrorCode(error);
    }
    expect(negativeOnHandCode).toBe("23514");

    let negativeReservedCode: string | undefined;
    try {
      await db.execute(
        sql`UPDATE stock_levels SET reserved_quantity = -1 WHERE id = ${existingLevel.id}`,
      );
    } catch (error) {
      negativeReservedCode = getPostgresErrorCode(error);
    }
    expect(negativeReservedCode).toBe("23514");

    let reservedExceedsOnHandCode: string | undefined;
    try {
      await db.execute(
        sql`UPDATE stock_levels SET reserved_quantity = on_hand_quantity + 1 WHERE id = ${existingLevel.id}`,
      );
    } catch (error) {
      reservedExceedsOnHandCode = getPostgresErrorCode(error);
    }
    expect(reservedExceedsOnHandCode).toBe("23514");

    let nonPositiveMovementCode: string | undefined;
    try {
      await db.execute(sql`
        INSERT INTO stock_movements (
          organization_id,
          warehouse_id,
          item_id,
          to_location_id,
          quantity,
          type,
          reason
        ) VALUES (
          ${seededIds.organizationId},
          ${seededIds.warehouseId},
          ${existingLevel.itemId},
          ${existingLevel.locationId},
          0,
          'adjustment',
          'Invalid zero quantity test'
        )
      `);
    } catch (error) {
      nonPositiveMovementCode = getPostgresErrorCode(error);
    }
    expect(nonPositiveMovementCode).toBe("23514");
  });

  it("enforces PostgreSQL CHECK constraints (>= 0.01) on item dimensions and weight", async () => {
    let zeroWidthCode: string | undefined;
    try {
      await db.execute(sql`
        INSERT INTO items (
          organization_id,
          sku,
          name,
          width_millimeters,
          status
        ) VALUES (
          ${seededIds.organizationId},
          'TEST-INVALID-WIDTH',
          'Invalid Width Item',
          0.00,
          'draft'
        )
      `);
    } catch (error) {
      zeroWidthCode = getPostgresErrorCode(error);
    }
    expect(zeroWidthCode).toBe("23514");

    let zeroWeightCode: string | undefined;
    try {
      await db.execute(sql`
        INSERT INTO items (
          organization_id,
          sku,
          name,
          weight_grams,
          status
        ) VALUES (
          ${seededIds.organizationId},
          'TEST-INVALID-WEIGHT',
          'Invalid Weight Item',
          0.00,
          'draft'
        )
      `);
    } catch (error) {
      zeroWeightCode = getPostgresErrorCode(error);
    }
    expect(zeroWeightCode).toBe("23514");

    const insertedBoundary = await db
      .insert(items)
      .values({
        organizationId: seededIds.organizationId,
        sku: "TEST-VALID-BOUNDARY",
        name: "Valid Minimum Boundary Item",
        widthMillimeters: 0.01,
        heightMillimeters: 0.01,
        lengthMillimeters: 0.01,
        weightGrams: 0.01,
        status: "draft",
      })
      .returning({ id: items.id });

    expect(insertedBoundary).toHaveLength(1);
    if (insertedBoundary[0]) {
      await db.delete(items).where(eq(items.id, insertedBoundary[0].id));
    }
  });

  it("throws explicit errors when initialMovements contains unresolved location codes or actorUsername", async () => {
    const baseInvalidSeed = (
      override: Partial<SeedDataset["initialMovements"][number]>,
      slug: string,
    ): SeedDataset => ({
      ...seedData,
      organization: {
        name: "Invalid Reference Test Org",
        slug,
      },
      initialMovements: [
        {
          ...seedData.initialMovements[0]!,
          ...override,
        },
      ],
    });

    await expect(
      seedDatabase(
        db,
        baseInvalidSeed(
          { fromLocationCode: "MISSING-BIN-99" },
          "invalid-from-location-test",
        ),
      ),
    ).rejects.toThrow(/Unknown fromLocationCode "MISSING-BIN-99"/);

    await expect(
      seedDatabase(
        db,
        baseInvalidSeed(
          { toLocationCode: "MISSING-BIN-88" },
          "invalid-to-location-test",
        ),
      ),
    ).rejects.toThrow(/Unknown toLocationCode "MISSING-BIN-88"/);

    await expect(
      seedDatabase(
        db,
        baseInvalidSeed(
          { actorUsername: "missing-user" },
          "invalid-actor-test",
        ),
      ),
    ).rejects.toThrow(/Unknown actorUsername "missing-user"/);

    const leakedOrgs = await db
      .select()
      .from(organizations)
      .where(eq(organizations.slug, "invalid-from-location-test"));
    expect(leakedOrgs).toHaveLength(0);
  });

  it("enforces append-only stock_movements, actor attribution retention, scope-qualified foreign keys, and active item completeness", async () => {
    const [movement] = await db
      .select({
        id: stockMovements.id,
        actorUserId: stockMovements.actorUserId,
      })
      .from(stockMovements)
      .where(eq(stockMovements.organizationId, seededIds.organizationId))
      .limit(1);
    expect(movement).toBeDefined();
    expect(movement?.actorUserId).toBeTruthy();

    let updateCode: string | undefined;
    try {
      await db.execute(sql`
        UPDATE stock_movements
        SET quantity = quantity + 1
        WHERE id = ${movement!.id}
      `);
    } catch (error) {
      updateCode = getPostgresErrorCode(error);
    }
    expect(updateCode).toBe("42501");

    let deleteMovementCode: string | undefined;
    try {
      await db.execute(sql`
        DELETE FROM stock_movements
        WHERE id = ${movement!.id}
      `);
    } catch (error) {
      deleteMovementCode = getPostgresErrorCode(error);
    }
    expect(deleteMovementCode).toBe("42501");

    let deleteUserCode: string | undefined;
    try {
      await db.execute(sql`
        DELETE FROM users
        WHERE id = ${movement!.actorUserId}
      `);
    } catch (error) {
      deleteUserCode = getPostgresErrorCode(error);
    }
    expect(deleteUserCode).toBe("23503");

    // Cross-organization member_roles and cross-warehouse stock_levels are rejected
    const [otherOrg] = await db
      .insert(organizations)
      .values({ name: "Isolation Check Org", slug: `iso-${Date.now()}` })
      .returning({ id: organizations.id });
    expect(otherOrg).toBeDefined();

    try {
      const [otherRole] = await db
        .insert(roles)
        .values({
          organizationId: otherOrg!.id,
          key: "picker",
          name: "Picker",
          isPreset: true,
          permissions: ["orders.pick"],
        })
        .returning({ id: roles.id });
      const [seededMember] = await db
        .select({ id: members.id })
        .from(members)
        .where(eq(members.organizationId, seededIds.organizationId))
        .limit(1);

      let crossOrgRoleCode: string | undefined;
      try {
        await db.insert(memberRoles).values({
          organizationId: seededIds.organizationId,
          memberId: seededMember!.id,
          roleId: otherRole!.id,
        });
      } catch (error) {
        crossOrgRoleCode = getPostgresErrorCode(error);
      }
      expect(crossOrgRoleCode).toBe("23503");

      const [otherWarehouse] = await db
        .insert(warehouses)
        .values({
          organizationId: seededIds.organizationId,
          code: `WH-OTHER-${Date.now()}`,
          name: "Other Warehouse",
        })
        .returning({ id: warehouses.id });
      const [otherZone] = await db
        .insert(zones)
        .values({
          organizationId: seededIds.organizationId,
          warehouseId: otherWarehouse!.id,
          code: `Z-OTHER-${Date.now()}`,
          name: "Other Warehouse Zone",
          type: "storage",
        })
        .returning({ id: zones.id });
      const [seededZone] = await db
        .select({ id: zones.id })
        .from(zones)
        .where(eq(zones.warehouseId, seededIds.warehouseId))
        .limit(1);
      const [otherLocation] = await db
        .insert(locations)
        .values({
          organizationId: seededIds.organizationId,
          warehouseId: otherWarehouse!.id,
          zoneId: otherZone!.id,
          code: `LOC-OTHER-${Date.now()}`,
          kind: "bin",
        })
        .returning({ id: locations.id });
      const [seededItem] = await db
        .select({ id: items.id })
        .from(items)
        .where(eq(items.organizationId, seededIds.organizationId))
        .limit(1);

      let crossWarehouseStockCode: string | undefined;
      try {
        await db.insert(stockLevels).values({
          organizationId: seededIds.organizationId,
          warehouseId: seededIds.warehouseId,
          itemId: seededItem!.id,
          locationId: otherLocation!.id,
          onHandQuantity: 5,
          reservedQuantity: 0,
        });
      } catch (error) {
        crossWarehouseStockCode = getPostgresErrorCode(error);
      }
      expect(crossWarehouseStockCode).toBe("23503");

      // Cross-org item_barcodes, cross-org zones, and cross-warehouse locations.zone_id are rejected
      let crossOrgBarcodeCode: string | undefined;
      try {
        await db.insert(itemBarcodes).values({
          organizationId: otherOrg!.id,
          itemId: seededItem!.id,
          barcode: `CROSS-${Date.now()}`,
        });
      } catch (error) {
        crossOrgBarcodeCode = getPostgresErrorCode(error);
      }
      expect(crossOrgBarcodeCode).toBe("23503");

      let crossOrgZoneCode: string | undefined;
      try {
        await db.insert(zones).values({
          organizationId: otherOrg!.id,
          warehouseId: otherWarehouse!.id,
          code: `Z-CROSS-${Date.now()}`,
          name: "Cross Org Zone",
          type: "storage",
        });
      } catch (error) {
        crossOrgZoneCode = getPostgresErrorCode(error);
      }
      expect(crossOrgZoneCode).toBe("23503");

      let crossWarehouseLocationZoneCode: string | undefined;
      try {
        await db.insert(locations).values({
          organizationId: seededIds.organizationId,
          warehouseId: otherWarehouse!.id,
          zoneId: seededZone!.id,
          code: `LOC-MISMATCH-${Date.now()}`,
          kind: "bin",
        });
      } catch (error) {
        crossWarehouseLocationZoneCode = getPostgresErrorCode(error);
      }
      expect(crossWarehouseLocationZoneCode).toBe("23503");

      await db.delete(locations).where(eq(locations.id, otherLocation!.id));
      await db.delete(zones).where(eq(zones.id, otherZone!.id));
      await db.delete(warehouses).where(eq(warehouses.id, otherWarehouse!.id));
    } finally {
      await db.delete(organizations).where(eq(organizations.id, otherOrg!.id));
    }

    // Active item requires measurements, non-whitespace photo, and non-whitespace barcode, and rejects NaN
    let missingPhotoCode: string | undefined;
    try {
      await db.insert(items).values({
        organizationId: seededIds.organizationId,
        sku: `NO-PHOTO-${Date.now()}`,
        name: "Incomplete Active Item",
        widthMillimeters: 10,
        heightMillimeters: 10,
        lengthMillimeters: 10,
        weightGrams: 10,
        photoUrl: "\t",
        status: "active",
      });
    } catch (error) {
      missingPhotoCode = getPostgresErrorCode(error);
    }
    expect(missingPhotoCode).toBe("23514");

    // Draft item with only tab barcode cannot be activated
    const [tabBarcodeDraft] = await db
      .insert(items)
      .values({
        organizationId: seededIds.organizationId,
        sku: `TAB-BC-${Date.now()}`,
        name: "Tab Barcode Item",
        widthMillimeters: 10,
        heightMillimeters: 10,
        lengthMillimeters: 10,
        weightGrams: 10,
        photoUrl: "https://res.cloudinary.com/demo/image/upload/v1/wco/test.jpg",
        status: "draft",
      })
      .returning({ id: items.id });
    try {
      await db.insert(itemBarcodes).values({
        organizationId: seededIds.organizationId,
        itemId: tabBarcodeDraft!.id,
        barcode: "\t",
      });
      let tabBarcodeActivationCode: string | undefined;
      try {
        await db
          .update(items)
          .set({ status: "active" })
          .where(eq(items.id, tabBarcodeDraft!.id));
      } catch (error) {
        tabBarcodeActivationCode = getPostgresErrorCode(error);
      }
      expect(tabBarcodeActivationCode).toBe("23514");
    } finally {
      await db.delete(items).where(eq(items.id, tabBarcodeDraft!.id));
    }

    let missingBarcodeCode: string | undefined;
    try {
      await db.insert(items).values({
        organizationId: seededIds.organizationId,
        sku: `NO-BARCODE-${Date.now()}`,
        name: "No Barcode Active Item",
        widthMillimeters: 10,
        heightMillimeters: 10,
        lengthMillimeters: 10,
        weightGrams: 10,
        photoUrl: "https://res.cloudinary.com/demo/image/upload/v1/wco/test.jpg",
        status: "active",
      });
    } catch (error) {
      missingBarcodeCode = getPostgresErrorCode(error);
    }
    expect(missingBarcodeCode).toBe("23514");

    let nanMeasurementCode: string | undefined;
    try {
      await db.execute(sql`
        INSERT INTO items (organization_id, sku, name, width_millimeters, status)
        VALUES (${seededIds.organizationId}, ${`NAN-${Date.now()}`}, 'NaN Item', 'NaN'::numeric, 'draft')
      `);
    } catch (error) {
      nanMeasurementCode = getPostgresErrorCode(error);
    }
    expect(nanMeasurementCode).toBe("23514");

    const [activeItem] = await db
      .select({ id: items.id })
      .from(items)
      .where(eq(items.sku, "WCO-USB-001"));
    expect(activeItem).toBeDefined();

    let deleteLastBarcodeCode: string | undefined;
    try {
      await db
        .delete(itemBarcodes)
        .where(eq(itemBarcodes.itemId, activeItem!.id));
    } catch (error) {
      deleteLastBarcodeCode = getPostgresErrorCode(error);
    }
    expect(deleteLastBarcodeCode).toBe("23514");
  });
});
