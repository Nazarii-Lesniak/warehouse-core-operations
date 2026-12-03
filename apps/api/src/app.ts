import { OpenAPIHono, createRoute, z } from "@hono/zod-openapi";
import { Scalar } from "@scalar/hono-api-reference";
import { sql } from "drizzle-orm";
import { cors } from "hono/cors";
import type { Database } from "@wco/db";
import { API_ERROR_CODES } from "@wco/shared";
import type { WarehouseHubNamespace } from "./durable-objects/warehouse-hub";
import {
  requireAuth,
  requireWarehouseAccess,
  type ApiEnv,
} from "./middleware/tenant";
import type { AuthInstance } from "./modules/auth/auth";

export interface ApiAppDeps {
  readonly db: Database;
  readonly auth: AuthInstance;
  readonly warehouseHub: WarehouseHubNamespace;
  readonly webOrigins?: ReadonlyArray<string>;
}

const apiErrorCodeValues = [
  API_ERROR_CODES.UNAUTHORIZED,
  API_ERROR_CODES.FORBIDDEN,
  API_ERROR_CODES.VALIDATION_ERROR,
  API_ERROR_CODES.NOT_FOUND,
  API_ERROR_CODES.CONFLICT,
  API_ERROR_CODES.INSUFFICIENT_STOCK,
  API_ERROR_CODES.CONSOLIDATION_CUSTOMER_MISMATCH,
  API_ERROR_CODES.INVALID_WS_TICKET,
  API_ERROR_CODES.INTERNAL_ERROR,
] as const;

const apiErrorSchema = z.object({
  code: z.enum(apiErrorCodeValues),
  message: z.string(),
});

const healthSuccessSchema = z.object({
  status: z.literal("ok"),
  database: z.literal("ok"),
});

const healthErrorSchema = z.object({
  status: z.literal("error"),
  database: z.literal("error"),
  code: z.enum(apiErrorCodeValues),
  message: z.string(),
});

const meResponseSchema = z.object({
  user: z.object({
    id: z.string(),
    name: z.string(),
    email: z.string(),
    emailVerified: z.boolean(),
    image: z.string().nullable(),
    username: z.string().nullable(),
    displayUsername: z.string().nullable(),
    preferredLocale: z.string(),
  }),
  organization: z.object({
    id: z.string().uuid(),
    name: z.string(),
    slug: z.string(),
    isDemo: z.boolean(),
  }),
  member: z.object({
    id: z.string().uuid(),
    organizationId: z.string().uuid(),
    userId: z.string().nullable(),
    name: z.string(),
    hireDate: z.string(),
    status: z.enum(["active", "invited", "disabled"]),
    mustChangePassword: z.boolean(),
    isDemoAccount: z.boolean(),
  }),
  permissions: z.array(z.string()),
});

const wsTicketParamsSchema = z.object({
  warehouseId: z.string().uuid(),
});

const wsTicketResponseSchema = z.object({
  ticket: z.string(),
  expiresAt: z.string(),
  warehouseId: z.string().uuid(),
});

const healthRoute = createRoute({
  method: "get",
  path: "/api/v1/health",
  tags: ["System"],
  summary: "API and PostgreSQL health check",
  responses: {
    200: {
      description: "Service and PostgreSQL connection are healthy",
      content: {
        "application/json": {
          schema: healthSuccessSchema,
        },
      },
    },
    503: {
      description: "PostgreSQL connectivity check failed",
      content: {
        "application/json": {
          schema: healthErrorSchema,
        },
      },
    },
  },
});

const meRoute = createRoute({
  method: "get",
  path: "/api/v1/me",
  tags: ["Workspace"],
  summary: "Get authenticated user, active organization, membership, and permissions",
  middleware: [requireAuth],
  responses: {
    200: {
      description: "Authenticated workspace context",
      content: {
        "application/json": {
          schema: meResponseSchema,
        },
      },
    },
    401: {
      description: "Authentication required",
      content: {
        "application/json": {
          schema: apiErrorSchema,
        },
      },
    },
    403: {
      description: "Active organization membership required",
      content: {
        "application/json": {
          schema: apiErrorSchema,
        },
      },
    },
  },
});

const wsTicketRoute = createRoute({
  method: "post",
  path: "/api/v1/warehouses/{warehouseId}/ws-ticket",
  tags: ["Realtime"],
  summary: "Issue a short-lived, single-use WebSocket ticket for WarehouseHub",
  middleware: [requireAuth, requireWarehouseAccess()],
  request: {
    params: wsTicketParamsSchema,
  },
  responses: {
    200: {
      description: "Single-use WebSocket ticket issued",
      content: {
        "application/json": {
          schema: wsTicketResponseSchema,
        },
      },
    },
    400: {
      description: "Invalid warehouseId parameter",
      content: {
        "application/json": {
          schema: apiErrorSchema,
        },
      },
    },
    401: {
      description: "Authentication required",
      content: {
        "application/json": {
          schema: apiErrorSchema,
        },
      },
    },
    403: {
      description: "Warehouse access forbidden",
      content: {
        "application/json": {
          schema: apiErrorSchema,
        },
      },
    },
    404: {
      description: "Warehouse not found",
      content: {
        "application/json": {
          schema: apiErrorSchema,
        },
      },
    },
    500: {
      description: "Ticket issuance failed",
      content: {
        "application/json": {
          schema: apiErrorSchema,
        },
      },
    },
  },
});

/**
 * Builds the OpenAPI 3.1 Hono application with CORS, Better Auth routes,
 * tenant/permission guards, WarehouseHub ticket issuance, and Scalar docs.
 */
export function createApp(deps: ApiAppDeps): OpenAPIHono<ApiEnv> {
  const app = new OpenAPIHono<ApiEnv>({
    defaultHook: (result, c) => {
      if (!result.success) {
        const message =
          result.error.issues.map((issue) => issue.message).join("; ") ||
          "Request validation failed";
        return c.json(
          {
            code: API_ERROR_CODES.VALIDATION_ERROR,
            message,
          },
          400,
        );
      }
      return undefined;
    },
  });

  const allowedOrigins =
    deps.webOrigins && deps.webOrigins.length > 0
      ? [...deps.webOrigins]
      : ["http://localhost:3000"];

  // Register WebSocket upgrade route before CORS middleware so Hono returns the
  // Durable Object 101 Switching Protocols Response untouched without header reconstruction.
  app.get("/api/v1/warehouses/:warehouseId/ws", async (c) => {
    const parsed = wsTicketParamsSchema.safeParse({
      warehouseId: c.req.param("warehouseId"),
    });
    if (!parsed.success) {
      return c.json(
        {
          code: API_ERROR_CODES.VALIDATION_ERROR,
          message: "Invalid warehouseId parameter",
        },
        400,
      );
    }

    const hubId = deps.warehouseHub.idFromName(
      parsed.data.warehouseId.toLowerCase(),
    );
    const hubStub = deps.warehouseHub.get(hubId);
    return hubStub.fetch(c.req.raw);
  });

  const apiCorsMiddleware = cors({
    origin: allowedOrigins,
    allowHeaders: ["Content-Type", "Authorization"],
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    credentials: true,
  });

  app.use("/api/*", async (c, next) => {
    if (/^\/api\/v1\/warehouses\/[^/]+\/ws\/?$/.test(c.req.path)) {
      await next();
      return;
    }
    return apiCorsMiddleware(c, next);
  });

  app.use("*", async (c, next) => {
    c.set("db", deps.db);
    c.set("auth", deps.auth);
    c.set("warehouseHub", deps.warehouseHub);
    await next();
  });

  app.openapi(healthRoute, async (c) => {
    try {
      await deps.db.execute(sql`SELECT 1`);
      return c.json({ status: "ok" as const, database: "ok" as const }, 200);
    } catch {
      return c.json(
        {
          status: "error" as const,
          database: "error" as const,
          code: API_ERROR_CODES.INTERNAL_ERROR,
          message: "Database health check failed",
        },
        503,
      );
    }
  });

  app.all("/api/v1/auth/*", (c) => deps.auth.handler(c.req.raw));

  app.openapi(meRoute, async (c) => {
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

    return c.json(
      {
        user: tenant.user,
        organization: tenant.organization,
        member: tenant.member,
        permissions: Array.from(tenant.permissions),
      },
      200,
    );
  });

  app.openapi(wsTicketRoute, async (c) => {
    const tenant = c.get("tenant");
    const warehouse = c.get("warehouse");
    if (!tenant || !warehouse) {
      return c.json(
        {
          code: API_ERROR_CODES.UNAUTHORIZED,
          message: "Authentication required",
        },
        401,
      );
    }

    const hubId = deps.warehouseHub.idFromName(warehouse.id.toLowerCase());
    const hubStub = deps.warehouseHub.get(hubId);

    const hubResponse = await hubStub.fetch(
      "https://warehouse-hub.internal/internal/tickets",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          organizationId: tenant.organization.id,
          warehouseId: warehouse.id,
          userId: tenant.user.id,
        }),
      },
    );

    if (!hubResponse.ok) {
      return c.json(
        {
          code: API_ERROR_CODES.INTERNAL_ERROR,
          message: "Failed to issue WebSocket ticket",
        },
        500,
      );
    }

    const issued = (await hubResponse.json()) as {
      ticket: string;
      expiresAt: string;
    };

    return c.json(
      {
        ticket: issued.ticket,
        expiresAt: issued.expiresAt,
        warehouseId: warehouse.id,
      },
      200,
    );
  });

  app.doc31("/api/openapi.json", {
    openapi: "3.1.0",
    info: {
      title: "Warehouse Core Operations API",
      version: "1.0.0",
    },
  });

  app.get(
    "/api/docs",
    Scalar({
      url: "/api/openapi.json",
      pageTitle: "Warehouse Core Operations API",
    }),
  );

  app.notFound((c) =>
    c.json(
      {
        code: API_ERROR_CODES.NOT_FOUND,
        message: "Route not found",
      },
      404,
    ),
  );

  app.onError((error, c) => {
    console.error("Unhandled API error:", error);
    return c.json(
      {
        code: API_ERROR_CODES.INTERNAL_ERROR,
        message: "Internal server error",
      },
      500,
    );
  });

  return app;
}
