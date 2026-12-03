import { and, eq } from "drizzle-orm";
import type { MiddlewareHandler } from "hono";
import { z } from "zod";
import {
  memberRoles,
  members,
  memberWarehouses,
  organizations,
  roles,
  users,
  warehouses,
  type Database,
  type MemberStatus,
  type WarehouseStatus,
} from "@wco/db";
import {
  API_ERROR_CODES,
  hasPermission,
  resolveMemberPermissions,
  type PermissionKey,
} from "@wco/shared";
import type { WarehouseHubNamespace } from "../durable-objects/warehouse-hub";
import type { AuthInstance } from "../modules/auth/auth";

export interface TenantContext {
  readonly user: {
    readonly id: string;
    readonly name: string;
    readonly email: string;
    readonly emailVerified: boolean;
    readonly image: string | null;
    readonly username: string | null;
    readonly displayUsername: string | null;
    readonly preferredLocale: string;
  };
  readonly session: {
    readonly id: string;
    readonly userId: string;
    readonly expiresAt: Date;
  };
  readonly organization: {
    readonly id: string;
    readonly name: string;
    readonly slug: string;
    readonly isDemo: boolean;
  };
  readonly member: {
    readonly id: string;
    readonly organizationId: string;
    readonly userId: string | null;
    readonly name: string;
    readonly hireDate: string;
    readonly status: MemberStatus;
    readonly mustChangePassword: boolean;
    readonly isDemoAccount: boolean;
  };
  readonly permissions: ReadonlySet<PermissionKey>;
}

export interface ScopedWarehouseContext {
  readonly id: string;
  readonly organizationId: string;
  readonly code: string;
  readonly name: string;
  readonly status: WarehouseStatus;
}

export interface ApiVariables {
  db: Database;
  auth: AuthInstance;
  warehouseHub: WarehouseHubNamespace;
  tenant?: TenantContext;
  warehouse?: ScopedWarehouseContext;
}

export type ApiEnv = {
  Variables: ApiVariables;
};

const warehouseIdSchema = z.string().uuid();

/**
 * Verifies the Better Auth session cookie/token, loads the user's active
 * organization membership, and computes the union of all assigned role permissions.
 */
export const requireAuth: MiddlewareHandler<ApiEnv> = async (c, next) => {
  const auth = c.get("auth");
  const db = c.get("db");

  const sessionResult = await auth.api.getSession({
    headers: c.req.raw.headers,
  });

  if (!sessionResult || !sessionResult.user || !sessionResult.session) {
    return c.json(
      {
        code: API_ERROR_CODES.UNAUTHORIZED,
        message: "Authentication required",
      },
      401,
    );
  }

  const [membershipRow] = await db
    .select({
      user: {
        id: users.id,
        name: users.name,
        email: users.email,
        emailVerified: users.emailVerified,
        image: users.image,
        username: users.username,
        displayUsername: users.displayUsername,
        preferredLocale: users.preferredLocale,
      },
      organization: {
        id: organizations.id,
        name: organizations.name,
        slug: organizations.slug,
        isDemo: organizations.isDemo,
      },
      member: {
        id: members.id,
        organizationId: members.organizationId,
        userId: members.userId,
        name: members.name,
        hireDate: members.hireDate,
        status: members.status,
        mustChangePassword: members.mustChangePassword,
        isDemoAccount: members.isDemoAccount,
      },
    })
    .from(members)
    .innerJoin(organizations, eq(members.organizationId, organizations.id))
    .innerJoin(users, eq(members.userId, users.id))
    .where(eq(members.userId, sessionResult.user.id))
    .limit(1);

  if (!membershipRow) {
    return c.json(
      {
        code: API_ERROR_CODES.FORBIDDEN,
        message: "Organization membership required",
      },
      403,
    );
  }

  if (membershipRow.member.status !== "active") {
    return c.json(
      {
        code: API_ERROR_CODES.FORBIDDEN,
        message: "Organization membership is not active",
      },
      403,
    );
  }

  const assignedRoles = await db
    .select({
      permissions: roles.permissions,
    })
    .from(memberRoles)
    .innerJoin(
      roles,
      and(
        eq(memberRoles.roleId, roles.id),
        eq(roles.organizationId, membershipRow.organization.id),
      ),
    )
    .where(
      and(
        eq(memberRoles.organizationId, membershipRow.organization.id),
        eq(memberRoles.memberId, membershipRow.member.id),
      ),
    );

  const permissions = resolveMemberPermissions(
    assignedRoles.map((roleRow) => roleRow.permissions),
  );

  c.set("tenant", {
    user: membershipRow.user,
    session: {
      id: sessionResult.session.id,
      userId: sessionResult.session.userId,
      expiresAt: sessionResult.session.expiresAt,
    },
    organization: membershipRow.organization,
    member: membershipRow.member,
    permissions,
  });

  await next();
};

/**
 * Enforces that the authenticated member holds the required canonical permission key.
 * Never checks role names.
 */
export function requirePermission(
  permission: PermissionKey,
): MiddlewareHandler<ApiEnv> {
  return async (c, next) => {
    const tenant = c.get("tenant");
    if (!tenant) {
      return c.json(
        {
          code: API_ERROR_CODES.UNAUTHORIZED,
          message: "Authentication required",
        },
        401,
      );
    }

    if (!hasPermission(tenant.permissions, permission)) {
      return c.json(
        {
          code: API_ERROR_CODES.FORBIDDEN,
          message: `Missing required permission: ${permission}`,
        },
        403,
      );
    }

    await next();
  };
}

/**
 * Validates that the `:warehouseId` route parameter belongs to the caller's
 * organization and that any explicit `memberWarehouses` assignments permit access.
 */
export function requireWarehouseAccess(): MiddlewareHandler<ApiEnv> {
  return async (c, next) => {
    const tenant = c.get("tenant");
    if (!tenant) {
      return c.json(
        {
          code: API_ERROR_CODES.UNAUTHORIZED,
          message: "Authentication required",
        },
        401,
      );
    }

    const rawWarehouseId = c.req.param("warehouseId");
    const parsedWarehouseId = warehouseIdSchema.safeParse(rawWarehouseId);
    if (!parsedWarehouseId.success) {
      return c.json(
        {
          code: API_ERROR_CODES.VALIDATION_ERROR,
          message: "Invalid warehouseId parameter",
        },
        400,
      );
    }

    const db = c.get("db");
    const [warehouse] = await db
      .select({
        id: warehouses.id,
        organizationId: warehouses.organizationId,
        code: warehouses.code,
        name: warehouses.name,
        status: warehouses.status,
      })
      .from(warehouses)
      .where(eq(warehouses.id, parsedWarehouseId.data))
      .limit(1);

    if (!warehouse) {
      return c.json(
        {
          code: API_ERROR_CODES.NOT_FOUND,
          message: "Warehouse not found",
        },
        404,
      );
    }

    if (warehouse.organizationId !== tenant.organization.id) {
      return c.json(
        {
          code: API_ERROR_CODES.FORBIDDEN,
          message: "Access to another organization warehouse is forbidden",
        },
        403,
      );
    }

    const assignedWarehouses = await db
      .select({ warehouseId: memberWarehouses.warehouseId })
      .from(memberWarehouses)
      .where(
        and(
          eq(memberWarehouses.organizationId, tenant.organization.id),
          eq(memberWarehouses.memberId, tenant.member.id),
        ),
      );

    if (
      assignedWarehouses.length > 0 &&
      !assignedWarehouses.some((entry) => entry.warehouseId === warehouse.id)
    ) {
      return c.json(
        {
          code: API_ERROR_CODES.FORBIDDEN,
          message: "Member is not assigned to this warehouse",
        },
        403,
      );
    }

    c.set("warehouse", warehouse);
    await next();
  };
}
