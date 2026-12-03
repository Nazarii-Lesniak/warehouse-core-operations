/**
 * Canonical permission registry. Endpoints and UI actions check permission keys
 * exclusively rather than role names.
 */
export const PERMISSIONS = {
  STAFF_MANAGE: "staff.manage",
  ROLES_MANAGE: "roles.manage",
  BILLING_MANAGE: "billing.manage",
  ORGANIZATION_SETTINGS: "organization.settings",
  WAREHOUSES_MANAGE: "warehouses.manage",
  CATALOG_MANAGE: "catalog.manage",
  ORDERS_MANAGE: "orders.manage",
  APPROVALS_MANAGE: "approvals.manage",
  ANALYTICS_VIEW_ALL: "analytics.view_all",
  RECEIVING_EXECUTE: "receiving.execute",
  CATALOG_UPLOAD_PHOTO: "catalog.upload_photo",
  CATALOG_ADD_BARCODE: "catalog.add_barcode",
  CATALOG_UPDATE_DIMENSIONS: "catalog.update_dimensions",
  WRITE_OFFS_REQUEST: "write_offs.request",
  ORDERS_PICK: "orders.pick",
  ORDERS_PACK: "orders.pack",
  STOCK_TRANSFER: "stock.transfer",
  STOCK_COUNT: "stock.count",
  ANALYTICS_VIEW_OWN: "analytics.view_own",
} as const;

/** Union of all valid permission keys in the system. */
export type PermissionKey = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

/** Canonical read-only preset role keys shipped with every organization. */
export const PRESET_ROLE_KEYS = [
  "manager",
  "administrator",
  "receiver",
  "picker",
  "packer",
  "labeler",
] as const;

/** Union of the six canonical preset role keys. */
export type PresetRoleKey = (typeof PRESET_ROLE_KEYS)[number];

const FLOOR_BASE_PERMISSIONS = [
  PERMISSIONS.STOCK_TRANSFER,
  PERMISSIONS.STOCK_COUNT,
  PERMISSIONS.ANALYTICS_VIEW_OWN,
] as const satisfies readonly PermissionKey[];

const RECEIVING_PERMISSIONS = [
  PERMISSIONS.RECEIVING_EXECUTE,
  PERMISSIONS.CATALOG_UPLOAD_PHOTO,
  PERMISSIONS.CATALOG_ADD_BARCODE,
  PERMISSIONS.CATALOG_UPDATE_DIMENSIONS,
] as const satisfies readonly PermissionKey[];

/** Permission sets assigned to each of the six preset roles. */
export const PRESET_ROLE_PERMISSIONS: Record<
  PresetRoleKey,
  readonly PermissionKey[]
> = {
  manager: Object.values(PERMISSIONS),
  administrator: [
    PERMISSIONS.WAREHOUSES_MANAGE,
    PERMISSIONS.CATALOG_MANAGE,
    PERMISSIONS.ORDERS_MANAGE,
    PERMISSIONS.APPROVALS_MANAGE,
    PERMISSIONS.ANALYTICS_VIEW_ALL,
    ...RECEIVING_PERMISSIONS,
    PERMISSIONS.WRITE_OFFS_REQUEST,
    PERMISSIONS.ORDERS_PICK,
    PERMISSIONS.ORDERS_PACK,
    ...FLOOR_BASE_PERMISSIONS,
  ],
  receiver: [
    ...RECEIVING_PERMISSIONS,
    PERMISSIONS.WRITE_OFFS_REQUEST,
    ...FLOOR_BASE_PERMISSIONS,
  ],
  picker: [
    PERMISSIONS.ORDERS_PICK,
    PERMISSIONS.WRITE_OFFS_REQUEST,
    ...FLOOR_BASE_PERMISSIONS,
  ],
  packer: [PERMISSIONS.ORDERS_PACK, ...FLOOR_BASE_PERMISSIONS],
  labeler: [...FLOOR_BASE_PERMISSIONS],
};

/**
 * Computes the union of permission keys granted across all roles assigned to a member.
 */
export function resolveMemberPermissions(
  rolePermissionSets: ReadonlyArray<ReadonlyArray<PermissionKey>>,
): ReadonlySet<PermissionKey> {
  const granted = new Set<PermissionKey>();

  for (const permissionSet of rolePermissionSets) {
    for (const permission of permissionSet) {
      granted.add(permission);
    }
  }

  return granted;
}

/**
 * Checks whether a resolved permission set grants the required permission key.
 */
export function hasPermission(
  granted: ReadonlySet<PermissionKey>,
  required: PermissionKey,
): boolean {
  return granted.has(required);
}
