import { describe, expect, it } from "vitest";
import {
  PERMISSIONS,
  PRESET_ROLE_KEYS,
  PRESET_ROLE_PERMISSIONS,
  hasPermission,
  resolveMemberPermissions,
  type PermissionKey,
} from "../index";

describe("permission registry and preset roles", () => {
  it("defines the six canonical preset role keys", () => {
    expect(PRESET_ROLE_KEYS).toEqual([
      "manager",
      "administrator",
      "receiver",
      "picker",
      "packer",
      "labeler",
    ]);
  });

  it("grants manager every permission in PERMISSIONS", () => {
    const allPermissions = Object.values(PERMISSIONS);
    const managerSet = resolveMemberPermissions([
      PRESET_ROLE_PERMISSIONS.manager,
    ]);

    for (const permission of allPermissions) {
      expect(hasPermission(managerSet, permission)).toBe(true);
    }
    expect(managerSet.size).toBe(allPermissions.length);
  });

  it("grants administrator warehouse, catalog, order, approval, and full analytics permissions without staff/role/billing/settings", () => {
    const administratorSet = resolveMemberPermissions([
      PRESET_ROLE_PERMISSIONS.administrator,
    ]);

    expect(hasPermission(administratorSet, PERMISSIONS.WAREHOUSES_MANAGE)).toBe(
      true,
    );
    expect(hasPermission(administratorSet, PERMISSIONS.CATALOG_MANAGE)).toBe(
      true,
    );
    expect(hasPermission(administratorSet, PERMISSIONS.ORDERS_MANAGE)).toBe(
      true,
    );
    expect(hasPermission(administratorSet, PERMISSIONS.ANALYTICS_VIEW_ALL)).toBe(
      true,
    );
    expect(hasPermission(administratorSet, PERMISSIONS.APPROVALS_MANAGE)).toBe(
      true,
    );

    expect(hasPermission(administratorSet, PERMISSIONS.STAFF_MANAGE)).toBe(
      false,
    );
    expect(hasPermission(administratorSet, PERMISSIONS.ROLES_MANAGE)).toBe(
      false,
    );
    expect(hasPermission(administratorSet, PERMISSIONS.BILLING_MANAGE)).toBe(
      false,
    );
    expect(
      hasPermission(administratorSet, PERMISSIONS.ORGANIZATION_SETTINGS),
    ).toBe(false);
  });

  it("grants picker picking, transfer, count, and write-off request without receiving or catalog management/dimensions", () => {
    const pickerSet = resolveMemberPermissions([
      PRESET_ROLE_PERMISSIONS.picker,
    ]);

    expect(hasPermission(pickerSet, PERMISSIONS.ORDERS_PICK)).toBe(true);
    expect(hasPermission(pickerSet, PERMISSIONS.STOCK_TRANSFER)).toBe(true);
    expect(hasPermission(pickerSet, PERMISSIONS.STOCK_COUNT)).toBe(true);
    expect(hasPermission(pickerSet, PERMISSIONS.WRITE_OFFS_REQUEST)).toBe(true);

    expect(hasPermission(pickerSet, PERMISSIONS.RECEIVING_EXECUTE)).toBe(false);
    expect(hasPermission(pickerSet, PERMISSIONS.CATALOG_MANAGE)).toBe(false);
    expect(hasPermission(pickerSet, PERMISSIONS.CATALOG_UPDATE_DIMENSIONS)).toBe(
      false,
    );
  });

  it("grants receiver receiving execution and operational catalog enrichment permissions", () => {
    const receiverSet = resolveMemberPermissions([
      PRESET_ROLE_PERMISSIONS.receiver,
    ]);

    expect(hasPermission(receiverSet, PERMISSIONS.RECEIVING_EXECUTE)).toBe(
      true,
    );
    expect(hasPermission(receiverSet, PERMISSIONS.CATALOG_UPLOAD_PHOTO)).toBe(
      true,
    );
    expect(hasPermission(receiverSet, PERMISSIONS.CATALOG_ADD_BARCODE)).toBe(
      true,
    );
    expect(
      hasPermission(receiverSet, PERMISSIONS.CATALOG_UPDATE_DIMENSIONS),
    ).toBe(true);
    expect(hasPermission(receiverSet, PERMISSIONS.WRITE_OFFS_REQUEST)).toBe(
      true,
    );
  });

  it("grants packer packing, transfer, count, and own analytics without write-off requests or receiving", () => {
    const packerSet = resolveMemberPermissions([
      PRESET_ROLE_PERMISSIONS.packer,
    ]);

    expect(hasPermission(packerSet, PERMISSIONS.ORDERS_PACK)).toBe(true);
    expect(hasPermission(packerSet, PERMISSIONS.STOCK_TRANSFER)).toBe(true);
    expect(hasPermission(packerSet, PERMISSIONS.STOCK_COUNT)).toBe(true);
    expect(hasPermission(packerSet, PERMISSIONS.ANALYTICS_VIEW_OWN)).toBe(true);

    expect(hasPermission(packerSet, PERMISSIONS.WRITE_OFFS_REQUEST)).toBe(
      false,
    );
    expect(hasPermission(packerSet, PERMISSIONS.RECEIVING_EXECUTE)).toBe(false);
  });

  it("restricts labeler strictly to stock.transfer, stock.count, and analytics.view_own", () => {
    const labelerPermissions = [...PRESET_ROLE_PERMISSIONS.labeler].sort();

    expect(labelerPermissions).toEqual(
      [
        PERMISSIONS.ANALYTICS_VIEW_OWN,
        PERMISSIONS.STOCK_COUNT,
        PERMISSIONS.STOCK_TRANSFER,
      ].sort(),
    );
  });

  it("computes the union across multiple assigned roles", () => {
    const combinedSet = resolveMemberPermissions([
      PRESET_ROLE_PERMISSIONS.picker,
      PRESET_ROLE_PERMISSIONS.packer,
    ]);

    expect(hasPermission(combinedSet, PERMISSIONS.ORDERS_PICK)).toBe(true);
    expect(hasPermission(combinedSet, PERMISSIONS.ORDERS_PACK)).toBe(true);
    expect(hasPermission(combinedSet, PERMISSIONS.RECEIVING_EXECUTE)).toBe(
      false,
    );
  });

  it("supports custom roles granting all permissions", () => {
    const customAllPermissions: readonly PermissionKey[] =
      Object.values(PERMISSIONS);
    const grantedSet = resolveMemberPermissions([customAllPermissions]);

    for (const permission of customAllPermissions) {
      expect(hasPermission(grantedSet, permission)).toBe(true);
    }
  });
});
