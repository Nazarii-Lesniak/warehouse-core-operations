import { and, eq, inArray, sql } from "drizzle-orm";
import {
  PRESET_ROLE_KEYS,
  PRESET_ROLE_PERMISSIONS,
  itemStatusFromFields,
  type PresetRoleKey,
} from "@wco/shared";
import type { Database } from "./client.types";
import {
  customers,
  itemBarcodes,
  items,
  locations,
  memberRoles,
  members,
  organizations,
  roles,
  stockLevels,
  stockMovements,
  subscriptions,
  users,
  warehouses,
  warehouseSettings,
  zones,
  type LocationKind,
  type StockMovementType,
  type ZoneType,
} from "./schema/index";

export interface SeedDataset {
  readonly organization: {
    readonly name: string;
    readonly slug: string;
  };
  readonly warehouses: ReadonlyArray<{
    readonly code: string;
    readonly name: string;
  }>;
  readonly zones: ReadonlyArray<{
    readonly warehouseCode: string;
    readonly code: string;
    readonly name: string;
    readonly type: ZoneType;
  }>;
  readonly locations: ReadonlyArray<{
    readonly warehouseCode: string;
    readonly zoneCode: string;
    readonly code: string;
    readonly kind: LocationKind;
    readonly isDefaultReceiving?: boolean;
  }>;
  readonly members: ReadonlyArray<{
    readonly username: string;
    readonly name: string;
    readonly roles: ReadonlyArray<PresetRoleKey>;
    readonly hireDate: string;
  }>;
  readonly items: ReadonlyArray<{
    readonly sku: string;
    readonly name: string;
    readonly description: string;
    readonly priceCents: number;
    readonly specifications: Record<string, string>;
    readonly widthMillimeters: number | null;
    readonly heightMillimeters: number | null;
    readonly lengthMillimeters: number | null;
    readonly weightGrams: number | null;
    readonly barcodes: ReadonlyArray<string>;
    readonly photoUrl: string | null;
  }>;
  readonly customers: ReadonlyArray<{
    readonly externalCode: string;
    readonly name: string;
    readonly phone: string;
    readonly address: string;
  }>;
  readonly initialMovements: ReadonlyArray<{
    readonly warehouseCode: string;
    readonly itemSku: string;
    readonly fromLocationCode: string | null;
    readonly toLocationCode: string | null;
    readonly quantity: number;
    readonly type: StockMovementType;
    readonly actorUsername: string;
    readonly reason: string;
  }>;
}

type TransactionHandle = Parameters<Parameters<Database["transaction"]>[0]>[0];

const ROLE_DISPLAY_NAMES: Record<PresetRoleKey, string> = {
  manager: "Manager",
  administrator: "Administrator",
  receiver: "Receiver",
  picker: "Picker",
  packer: "Packer",
  labeler: "Labeler",
};

/**
 * Generates a deterministic RFC 4122-shaped UUID from an arbitrary seed key
 * using WebCrypto SHA-256 so repeated seed runs remain idempotent in both Node and Workers.
 */
async function deterministicUuid(seedKey: string): Promise<string> {
  const bytes = new TextEncoder().encode(seedKey);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  digest[6] = (digest[6]! & 0x0f) | 0x40;
  digest[8] = (digest[8]! & 0x3f) | 0x80;

  const hex = Array.from(digest.slice(0, 16), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");

  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

async function upsertOrganizationAndRoles(
  transaction: TransactionHandle,
  seedData: SeedDataset,
  now: Date,
): Promise<{
  readonly organizationId: string;
  readonly roleIdByKey: Map<PresetRoleKey, string>;
}> {
  const isDemo = seedData.organization.slug === "demo-warehouse";

  const [organization] = await transaction
    .insert(organizations)
    .values({
      name: seedData.organization.name,
      slug: seedData.organization.slug,
      isDemo,
    })
    .onConflictDoUpdate({
      target: organizations.slug,
      set: {
        name: seedData.organization.name,
        isDemo,
        updatedAt: now,
      },
    })
    .returning();

  if (!organization) {
    throw new Error("Failed to upsert seeded organization");
  }

  await transaction
    .insert(subscriptions)
    .values({
      organizationId: organization.id,
      plan: isDemo ? "pro" : "free",
      status: "active",
      provider: "paddle",
    })
    .onConflictDoUpdate({
      target: subscriptions.organizationId,
      set: {
        plan: isDemo ? "pro" : "free",
        status: "active",
        updatedAt: now,
      },
    });

  const roleIdByKey = new Map<PresetRoleKey, string>();
  for (const roleKey of PRESET_ROLE_KEYS) {
    const [role] = await transaction
      .insert(roles)
      .values({
        organizationId: organization.id,
        key: roleKey,
        name: ROLE_DISPLAY_NAMES[roleKey],
        isPreset: true,
        permissions: [...PRESET_ROLE_PERMISSIONS[roleKey]],
      })
      .onConflictDoUpdate({
        target: [roles.organizationId, roles.key],
        set: {
          name: ROLE_DISPLAY_NAMES[roleKey],
          isPreset: true,
          permissions: [...PRESET_ROLE_PERMISSIONS[roleKey]],
          updatedAt: now,
        },
      })
      .returning();

    if (!role) {
      throw new Error(`Failed to upsert preset role ${roleKey}`);
    }
    roleIdByKey.set(roleKey, role.id);
  }

  return { organizationId: organization.id, roleIdByKey };
}

async function upsertMembers(
  transaction: TransactionHandle,
  params: {
    readonly organizationId: string;
    readonly isDemo: boolean;
    readonly membersSeed: SeedDataset["members"];
    readonly roleIdByKey: Map<PresetRoleKey, string>;
    readonly now: Date;
  },
): Promise<Map<string, string>> {
  const userIdByUsername = new Map<string, string>();

  for (const memberSeed of params.membersSeed) {
    const [user] = await transaction
      .insert(users)
      .values({
        id: `seed-user-${memberSeed.username}`,
        name: memberSeed.name,
        email: `${memberSeed.username}@demo.wco.local`,
        emailVerified: true,
        username: memberSeed.username,
        displayUsername: memberSeed.username,
        preferredLocale: "uk",
      })
      .onConflictDoUpdate({
        target: users.username,
        set: {
          name: memberSeed.name,
          displayUsername: memberSeed.username,
          updatedAt: params.now,
        },
      })
      .returning();

    if (!user) {
      throw new Error(`Failed to upsert user ${memberSeed.username}`);
    }
    userIdByUsername.set(memberSeed.username, user.id);

    const [member] = await transaction
      .insert(members)
      .values({
        organizationId: params.organizationId,
        userId: user.id,
        name: memberSeed.name,
        hireDate: memberSeed.hireDate,
        status: "active",
        mustChangePassword: false,
        isDemoAccount: params.isDemo,
      })
      .onConflictDoUpdate({
        target: [members.organizationId, members.userId],
        set: {
          name: memberSeed.name,
          hireDate: memberSeed.hireDate,
          status: "active",
          isDemoAccount: params.isDemo,
          updatedAt: params.now,
        },
      })
      .returning();

    if (!member) {
      throw new Error(`Failed to upsert member ${memberSeed.username}`);
    }

    const desiredRoleIds = memberSeed.roles.map((roleKey) => {
      const roleId = params.roleIdByKey.get(roleKey);
      if (!roleId) {
        throw new Error(`Unknown preset role ${roleKey} in seed dataset`);
      }
      return roleId;
    });

    await transaction
      .delete(memberRoles)
      .where(
        and(
          eq(memberRoles.memberId, member.id),
          desiredRoleIds.length > 0
            ? sql`${memberRoles.roleId} NOT IN (${sql.join(
                desiredRoleIds.map((id) => sql`${id}`),
                sql`, `,
              )})`
            : sql`true`,
        ),
      );

    for (const roleId of desiredRoleIds) {
      await transaction
        .insert(memberRoles)
        .values({
          organizationId: params.organizationId,
          memberId: member.id,
          roleId,
        })
        .onConflictDoNothing({
          target: [memberRoles.memberId, memberRoles.roleId],
        });
    }
  }

  return userIdByUsername;
}

async function upsertWarehouseTopology(
  transaction: TransactionHandle,
  params: {
    readonly organizationId: string;
    readonly seedData: SeedDataset;
    readonly now: Date;
  },
): Promise<{
  readonly firstWarehouseId: string;
  readonly warehouseIdByCode: Map<string, string>;
  readonly locationIdByWarehouseAndCode: Map<string, string>;
}> {
  const warehouseIdByCode = new Map<string, string>();
  let firstWarehouseId: string | undefined;

  for (const warehouseSeed of params.seedData.warehouses) {
    const [warehouse] = await transaction
      .insert(warehouses)
      .values({
        organizationId: params.organizationId,
        code: warehouseSeed.code,
        name: warehouseSeed.name,
        status: "active",
      })
      .onConflictDoUpdate({
        target: [warehouses.organizationId, warehouses.code],
        set: {
          name: warehouseSeed.name,
          status: "active",
          updatedAt: params.now,
        },
      })
      .returning();

    if (!warehouse) {
      throw new Error(`Failed to upsert warehouse ${warehouseSeed.code}`);
    }

    warehouseIdByCode.set(warehouseSeed.code, warehouse.id);
    firstWarehouseId ??= warehouse.id;

    await transaction
      .insert(warehouseSettings)
      .values({
        organizationId: params.organizationId,
        warehouseId: warehouse.id,
      })
      .onConflictDoNothing({
        target: warehouseSettings.warehouseId,
      });
  }

  if (!firstWarehouseId) {
    throw new Error("Seed dataset must define at least one warehouse");
  }

  const zoneIdByWarehouseAndCode = new Map<string, string>();
  for (const zoneSeed of params.seedData.zones) {
    const warehouseId = warehouseIdByCode.get(zoneSeed.warehouseCode);
    if (!warehouseId) {
      throw new Error(`Unknown warehouseCode ${zoneSeed.warehouseCode}`);
    }

    const [zone] = await transaction
      .insert(zones)
      .values({
        organizationId: params.organizationId,
        warehouseId,
        code: zoneSeed.code,
        name: zoneSeed.name,
        type: zoneSeed.type,
      })
      .onConflictDoUpdate({
        target: [zones.warehouseId, zones.code],
        set: {
          name: zoneSeed.name,
          type: zoneSeed.type,
          updatedAt: params.now,
        },
      })
      .returning();

    if (!zone) {
      throw new Error(`Failed to upsert zone ${zoneSeed.code}`);
    }

    zoneIdByWarehouseAndCode.set(
      `${zoneSeed.warehouseCode}:${zoneSeed.code}`,
      zone.id,
    );
  }

  const locationIdByWarehouseAndCode = new Map<string, string>();
  for (const locationSeed of params.seedData.locations) {
    const warehouseId = warehouseIdByCode.get(locationSeed.warehouseCode);
    const zoneId = zoneIdByWarehouseAndCode.get(
      `${locationSeed.warehouseCode}:${locationSeed.zoneCode}`,
    );
    if (!warehouseId || !zoneId) {
      throw new Error(
        `Unknown warehouse/zone for location ${locationSeed.code}`,
      );
    }

    const [location] = await transaction
      .insert(locations)
      .values({
        organizationId: params.organizationId,
        warehouseId,
        zoneId,
        code: locationSeed.code,
        kind: locationSeed.kind,
        status: "active",
        isDefaultReceiving: locationSeed.isDefaultReceiving ?? false,
      })
      .onConflictDoUpdate({
        target: [locations.warehouseId, locations.code],
        set: {
          zoneId,
          kind: locationSeed.kind,
          status: "active",
          isDefaultReceiving: locationSeed.isDefaultReceiving ?? false,
          updatedAt: params.now,
        },
      })
      .returning();

    if (!location) {
      throw new Error(`Failed to upsert location ${locationSeed.code}`);
    }

    locationIdByWarehouseAndCode.set(
      `${locationSeed.warehouseCode}:${locationSeed.code}`,
      location.id,
    );
  }

  return {
    firstWarehouseId,
    warehouseIdByCode,
    locationIdByWarehouseAndCode,
  };
}

async function upsertCatalogAndCustomers(
  transaction: TransactionHandle,
  params: {
    readonly organizationId: string;
    readonly itemsSeed: SeedDataset["items"];
    readonly customersSeed: SeedDataset["customers"];
    readonly now: Date;
  },
): Promise<Map<string, string>> {
  const itemIdBySku = new Map<string, string>();

  const stagedItems: Array<{
    readonly itemId: string;
    readonly barcodes: ReadonlyArray<string>;
    readonly targetStatus: "draft" | "active";
  }> = [];

  for (const itemSeed of params.itemsSeed) {
    const { status } = itemStatusFromFields({
      widthMillimeters: itemSeed.widthMillimeters,
      heightMillimeters: itemSeed.heightMillimeters,
      lengthMillimeters: itemSeed.lengthMillimeters,
      weightGrams: itemSeed.weightGrams,
      barcodes: itemSeed.barcodes,
      photoUrl: itemSeed.photoUrl,
    });

    const [item] = await transaction
      .insert(items)
      .values({
        organizationId: params.organizationId,
        sku: itemSeed.sku,
        name: itemSeed.name,
        description: itemSeed.description,
        priceCents: itemSeed.priceCents,
        specifications: itemSeed.specifications,
        widthMillimeters: itemSeed.widthMillimeters,
        heightMillimeters: itemSeed.heightMillimeters,
        lengthMillimeters: itemSeed.lengthMillimeters,
        weightGrams: itemSeed.weightGrams,
        photoUrl: itemSeed.photoUrl,
        status: "draft",
      })
      .onConflictDoUpdate({
        target: [items.organizationId, items.sku],
        set: {
          name: itemSeed.name,
          description: itemSeed.description,
          priceCents: itemSeed.priceCents,
          specifications: itemSeed.specifications,
          widthMillimeters: itemSeed.widthMillimeters,
          heightMillimeters: itemSeed.heightMillimeters,
          lengthMillimeters: itemSeed.lengthMillimeters,
          weightGrams: itemSeed.weightGrams,
          photoUrl: itemSeed.photoUrl,
          status: "draft",
          updatedAt: params.now,
        },
      })
      .returning();

    if (!item) {
      throw new Error(`Failed to upsert item ${itemSeed.sku}`);
    }
    itemIdBySku.set(itemSeed.sku, item.id);
    stagedItems.push({
      itemId: item.id,
      barcodes: itemSeed.barcodes,
      targetStatus: status,
    });
  }

  for (const stagedItem of stagedItems) {
    if (stagedItem.barcodes.length === 0) {
      await transaction
        .delete(itemBarcodes)
        .where(eq(itemBarcodes.itemId, stagedItem.itemId));
      continue;
    }

    await transaction
      .delete(itemBarcodes)
      .where(
        and(
          eq(itemBarcodes.itemId, stagedItem.itemId),
          sql`${itemBarcodes.barcode} NOT IN (${sql.join(
            stagedItem.barcodes.map((barcode) => sql`${barcode}`),
            sql`, `,
          )})`,
        ),
      );

    for (const barcode of stagedItem.barcodes) {
      await transaction
        .insert(itemBarcodes)
        .values({
          organizationId: params.organizationId,
          itemId: stagedItem.itemId,
          barcode,
        })
        .onConflictDoUpdate({
          target: [itemBarcodes.organizationId, itemBarcodes.barcode],
          set: { itemId: stagedItem.itemId },
        });
    }
  }

  for (const stagedItem of stagedItems) {
    await transaction
      .update(items)
      .set({ status: stagedItem.targetStatus, updatedAt: params.now })
      .where(eq(items.id, stagedItem.itemId));
  }

  for (const customerSeed of params.customersSeed) {
    await transaction
      .insert(customers)
      .values({
        organizationId: params.organizationId,
        externalCode: customerSeed.externalCode,
        name: customerSeed.name,
        phone: customerSeed.phone,
        address: customerSeed.address,
      })
      .onConflictDoUpdate({
        target: [customers.organizationId, customers.externalCode],
        set: {
          name: customerSeed.name,
          phone: customerSeed.phone,
          address: customerSeed.address,
          updatedAt: params.now,
        },
      });
  }

  return itemIdBySku;
}

async function applyStockLevelDelta(
  transaction: TransactionHandle,
  params: {
    readonly organizationId: string;
    readonly warehouseId: string;
    readonly itemId: string;
    readonly locationId: string;
    readonly delta: number;
  },
): Promise<void> {
  const now = new Date();

  if (params.delta < 0) {
    const updated = await transaction
      .update(stockLevels)
      .set({
        onHandQuantity: sql`${stockLevels.onHandQuantity} + ${params.delta}`,
        updatedAt: now,
      })
      .where(
        and(
          eq(stockLevels.itemId, params.itemId),
          eq(stockLevels.locationId, params.locationId),
        ),
      )
      .returning({ id: stockLevels.id });

    if (updated.length === 0) {
      throw new Error(
        `Cannot subtract stock from missing stock_levels row (itemId=${params.itemId}, locationId=${params.locationId})`,
      );
    }
    return;
  }

  await transaction
    .insert(stockLevels)
    .values({
      organizationId: params.organizationId,
      warehouseId: params.warehouseId,
      itemId: params.itemId,
      locationId: params.locationId,
      onHandQuantity: params.delta,
      reservedQuantity: 0,
    })
    .onConflictDoUpdate({
      target: [stockLevels.itemId, stockLevels.locationId],
      set: {
        onHandQuantity: sql`${stockLevels.onHandQuantity} + ${params.delta}`,
        updatedAt: now,
      },
    });
}

function resolveMovementLocationId(
  locationIdByWarehouseAndCode: Map<string, string>,
  warehouseCode: string,
  locationCode: string | null,
  fieldName: "fromLocationCode" | "toLocationCode",
  movementIndex: number,
): string | null {
  if (locationCode === null) {
    return null;
  }

  const locationId = locationIdByWarehouseAndCode.get(
    `${warehouseCode}:${locationCode}`,
  );
  if (!locationId) {
    throw new Error(
      `Unknown ${fieldName} "${locationCode}" for warehouse "${warehouseCode}" in initialMovements[${movementIndex}]`,
    );
  }
  return locationId;
}

async function applyInitialMovements(
  transaction: TransactionHandle,
  params: {
    readonly organizationId: string;
    readonly organizationSlug: string;
    readonly initialMovements: SeedDataset["initialMovements"];
    readonly warehouseIdByCode: Map<string, string>;
    readonly itemIdBySku: Map<string, string>;
    readonly userIdByUsername: Map<string, string>;
    readonly locationIdByWarehouseAndCode: Map<string, string>;
  },
): Promise<void> {
  if (params.initialMovements.length === 0) {
    return;
  }

  const seededMovementIds = await Promise.all(
    params.initialMovements.map((movement, index) =>
      deterministicUuid(
        `seed:${params.organizationSlug}:movement:${index}:${movement.warehouseCode}:${movement.itemSku}:${movement.type}`,
      ),
    ),
  );

  const existingMovementIds = new Set(
    (
      await transaction
        .select({ id: stockMovements.id })
        .from(stockMovements)
        .where(inArray(stockMovements.id, seededMovementIds))
    ).map((row) => row.id),
  );

  for (const [index, movementSeed] of params.initialMovements.entries()) {
    const movementId = seededMovementIds[index]!;
    if (existingMovementIds.has(movementId)) {
      continue;
    }

    const warehouseId = params.warehouseIdByCode.get(movementSeed.warehouseCode);
    if (!warehouseId) {
      throw new Error(
        `Unknown warehouseCode "${movementSeed.warehouseCode}" in initialMovements[${index}]`,
      );
    }

    const itemId = params.itemIdBySku.get(movementSeed.itemSku);
    if (!itemId) {
      throw new Error(
        `Unknown itemSku "${movementSeed.itemSku}" in initialMovements[${index}]`,
      );
    }

    const actorUserId = params.userIdByUsername.get(movementSeed.actorUsername);
    if (!actorUserId) {
      throw new Error(
        `Unknown actorUsername "${movementSeed.actorUsername}" in initialMovements[${index}]`,
      );
    }

    const fromLocationId = resolveMovementLocationId(
      params.locationIdByWarehouseAndCode,
      movementSeed.warehouseCode,
      movementSeed.fromLocationCode,
      "fromLocationCode",
      index,
    );
    const toLocationId = resolveMovementLocationId(
      params.locationIdByWarehouseAndCode,
      movementSeed.warehouseCode,
      movementSeed.toLocationCode,
      "toLocationCode",
      index,
    );

    await transaction.insert(stockMovements).values({
      id: movementId,
      organizationId: params.organizationId,
      warehouseId,
      itemId,
      fromLocationId,
      toLocationId,
      quantity: movementSeed.quantity,
      type: movementSeed.type,
      actorUserId,
      reason: movementSeed.reason,
    });

    if (fromLocationId !== null) {
      await applyStockLevelDelta(transaction, {
        organizationId: params.organizationId,
        warehouseId,
        itemId,
        locationId: fromLocationId,
        delta: -movementSeed.quantity,
      });
    }

    if (toLocationId !== null) {
      await applyStockLevelDelta(transaction, {
        organizationId: params.organizationId,
        warehouseId,
        itemId,
        locationId: toLocationId,
        delta: movementSeed.quantity,
      });
    }
  }
}

/**
 * Idempotently seeds an organization, preset roles, demo members, warehouse topology,
 * catalog items/barcodes, customers, initial stock movements, and stock levels.
 */
export async function seedDatabase(
  db: Database,
  seedData: SeedDataset,
): Promise<{ organizationId: string; warehouseId: string }> {
  return db.transaction(async (transaction) => {
    const now = new Date();
    const isDemo = seedData.organization.slug === "demo-warehouse";

    const { organizationId, roleIdByKey } = await upsertOrganizationAndRoles(
      transaction,
      seedData,
      now,
    );
    const userIdByUsername = await upsertMembers(transaction, {
      organizationId,
      isDemo,
      membersSeed: seedData.members,
      roleIdByKey,
      now,
    });
    const {
      firstWarehouseId,
      warehouseIdByCode,
      locationIdByWarehouseAndCode,
    } = await upsertWarehouseTopology(transaction, {
      organizationId,
      seedData,
      now,
    });
    const itemIdBySku = await upsertCatalogAndCustomers(transaction, {
      organizationId,
      itemsSeed: seedData.items,
      customersSeed: seedData.customers,
      now,
    });

    await applyInitialMovements(transaction, {
      organizationId,
      organizationSlug: seedData.organization.slug,
      initialMovements: seedData.initialMovements,
      warehouseIdByCode,
      itemIdBySku,
      userIdByUsername,
      locationIdByWarehouseAndCode,
    });

    return {
      organizationId,
      warehouseId: firstWarehouseId,
    };
  });
}
