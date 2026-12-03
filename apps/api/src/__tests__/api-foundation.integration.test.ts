import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  accounts,
  createDb,
  memberRoles,
  members,
  memberWarehouses,
  organizations,
  roles,
  users,
  warehouses,
  type Database,
} from "@wco/db";
import {
  API_ERROR_CODES,
  PERMISSIONS,
  PRESET_ROLE_KEYS,
} from "@wco/shared";
import { createApp } from "../app";
import { WarehouseHub } from "../durable-objects/warehouse-hub";
import { hashPassword } from "../lib/password";
import { requireAuth, requirePermission } from "../middleware/tenant";
import { createAuth } from "../modules/auth/auth";

const DATABASE_URL =
  process.env.DATABASE_URL ??
  "postgresql://postgres:postgres@localhost:5432/wco";
const TEST_SECRET = "test-better-auth-secret-32-bytes-minimum-1234";

interface InMemoryWebSocket {
  readonly sentMessages: string[];
  closed: boolean;
  send: (data: string | ArrayBuffer | ArrayBufferView) => void;
  close: (code?: number, reason?: string) => void;
}

function createMockWebSocket(): InMemoryWebSocket {
  return {
    sentMessages: [],
    closed: false,
    send(data) {
      if (typeof data === "string") {
        this.sentMessages.push(data);
      } else {
        this.sentMessages.push(new TextDecoder().decode(data));
      }
    },
    close() {
      this.closed = true;
    },
  };
}

function createInMemoryDurableObjectHarness() {
  const hubs = new Map<
    string,
    {
      hub: WarehouseHub;
      acceptedSockets: Array<{ socket: InMemoryWebSocket; tags: string[] }>;
      storageMap: Map<string, unknown>;
    }
  >();

  const getOrCreateHub = (name: string) => {
    const existing = hubs.get(name);
    if (existing) {
      return existing;
    }

    const storageMap = new Map<string, unknown>();
    const acceptedSockets: Array<{ socket: InMemoryWebSocket; tags: string[] }> =
      [];

    const state = {
      id: {
        toString: () => name,
        equals: (other: DurableObjectId) => other.toString() === name,
        name,
      } as DurableObjectId,
      storage: {
        get: async <T = unknown>(key: string): Promise<T | undefined> =>
          storageMap.get(key) as T | undefined,
        put: async <T>(key: string, value: T): Promise<void> => {
          storageMap.set(key, value);
        },
        delete: async (key: string): Promise<boolean> =>
          storageMap.delete(key),
      } as unknown as DurableObjectStorage,
      blockConcurrencyWhile: async <T>(callback: () => Promise<T>): Promise<T> =>
        callback(),
      acceptWebSocket: (ws: WebSocket, tags: string[] = []): void => {
        acceptedSockets.push({
          socket: ws as unknown as InMemoryWebSocket,
          tags,
        });
      },
      getWebSockets: (): WebSocket[] =>
        acceptedSockets
          .filter((entry) => !entry.socket.closed)
          .map((entry) => entry.socket as unknown as WebSocket),
      waitUntil: () => {},
    } as unknown as DurableObjectState;

    const hub = new WarehouseHub(
      state,
      {
        DATABASE_URL,
        BETTER_AUTH_SECRET: TEST_SECRET,
        WAREHOUSE_HUB: namespace as unknown as DurableObjectNamespace,
      },
      {
        createWebSocketPair: () => {
          const client = createMockWebSocket() as unknown as WebSocket;
          const server = createMockWebSocket() as unknown as WebSocket;
          return [client, server];
        },
        createUpgradeResponse: (client) => {
          // Node's global Response rejects status 101; simulate Worker 101 response object cleanly.
          return {
            status: 101,
            ok: false,
            webSocket: client,
            headers: new Headers({ upgrade: "websocket" }),
          } as unknown as Response;
        },
      },
    );

    const entry = { hub, acceptedSockets, storageMap };
    hubs.set(name, entry);
    return entry;
  };

  const namespace = {
    idFromName(name: string): DurableObjectId {
      return {
        toString: () => name,
        equals: (other: DurableObjectId) => other.toString() === name,
        name,
      } as DurableObjectId;
    },
    get(id: DurableObjectId) {
      const entry = getOrCreateHub(id.toString());
      return {
        fetch: (input: RequestInfo | URL, init?: RequestInit) => {
          const request =
            input instanceof Request ? input : new Request(input, init);
          return entry.hub.fetch(request);
        },
      };
    },
  };

  return { namespace, getOrCreateHub };
}

function extractSessionCookieHeader(response: Response): string {
  const getSetCookie = (
    response.headers as Headers & { getSetCookie?: () => string[] }
  ).getSetCookie;
  const rawCookies =
    typeof getSetCookie === "function"
      ? getSetCookie.call(response.headers)
      : [response.headers.get("set-cookie") ?? ""].filter(Boolean);

  const pairs = rawCookies
    .map((cookie) => cookie.split(";")[0]?.trim())
    .filter((pair): pair is string => Boolean(pair));

  if (pairs.length === 0) {
    throw new Error("Expected Set-Cookie header in auth response");
  }
  return pairs.join("; ");
}

describe("API foundation integration", () => {
  let db: Database;
  let closeDb: () => Promise<void>;
  const createdOrganizationIds: string[] = [];
  const createdUserIds: string[] = [];

  const harness = createInMemoryDurableObjectHarness();
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    const client = createDb(DATABASE_URL, "node");
    db = client.db;
    closeDb = client.close;

    const auth = createAuth({
      db,
      secret: TEST_SECRET,
      baseUrl: "http://localhost",
      trustedOrigins: ["http://localhost", "http://localhost:3000"],
    });

    app = createApp({
      db,
      auth,
      warehouseHub: harness.namespace,
      webOrigins: ["http://localhost:3000"],
    });

    app.get(
      "/api/v1/_test/staff-manage",
      requireAuth,
      requirePermission(PERMISSIONS.STAFF_MANAGE),
      (c) => c.json({ ok: true }, 200),
    );
  });

  afterAll(async () => {
    if (createdOrganizationIds.length > 0) {
      await db
        .delete(organizations)
        .where(inArray(organizations.id, createdOrganizationIds));
    }
    if (createdUserIds.length > 0) {
      await db.delete(users).where(inArray(users.id, createdUserIds));
    }
    await closeDb();
  });

  it("GET /api/v1/health returns 200 with ok database status", async () => {
    const response = await app.request("http://localhost/api/v1/health");
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      status: string;
      database: string;
    };
    expect(body).toEqual({ status: "ok", database: "ok" });
  });

  it("GET /api/openapi.json returns OpenAPI 3.1.0 document and GET /api/docs serves Scalar", async () => {
    const openapiResponse = await app.request(
      "http://localhost/api/openapi.json",
    );
    expect(openapiResponse.status).toBe(200);
    const document = (await openapiResponse.json()) as {
      openapi: string;
      paths: Record<string, unknown>;
    };
    expect(document.openapi).toBe("3.1.0");
    expect(document.paths).toHaveProperty("/api/v1/health");
    expect(document.paths).toHaveProperty("/api/v1/me");
    expect(document.paths).toHaveProperty(
      "/api/v1/warehouses/{warehouseId}/ws-ticket",
    );

    const docsResponse = await app.request("http://localhost/api/docs");
    expect(docsResponse.status).toBe(200);
    const docsHtml = await docsResponse.text();
    expect(docsHtml).toContain("/api/openapi.json");
  });

  it("rejects unauthenticated GET /api/v1/me with 401 UNAUTHORIZED", async () => {
    const response = await app.request("http://localhost/api/v1/me");
    expect(response.status).toBe(401);
    const body = (await response.json()) as { code: string; message: string };
    expect(body.code).toBe(API_ERROR_CODES.UNAUTHORIZED);
  });

  it("provisions owner org + preset roles on username sign-up, enforces permissions, and guards cross-tenant ws-ticket", async () => {
    const uniqueTag = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const ownerUsername = `owner_${uniqueTag}`;
    const ownerPassword = "OwnerPassword123!";

    // 1. Username + password sign-up without email synthesizes placeholder email and provisions workspace
    const signUpResponse = await app.request(
      "http://localhost/api/v1/auth/sign-up/username",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          username: ownerUsername,
          password: ownerPassword,
          name: "Olena Owner",
        }),
      },
    );
    expect(signUpResponse.status).toBe(200);

    const ownerCookie = extractSessionCookieHeader(signUpResponse);

    // 2. GET /api/v1/me returns user, organization, member, and permissions including staff.manage
    const meResponse = await app.request("http://localhost/api/v1/me", {
      headers: { cookie: ownerCookie },
    });
    expect(meResponse.status).toBe(200);
    const meBody = (await meResponse.json()) as {
      user: { id: string; username: string; email: string; emailVerified: boolean };
      organization: { id: string; slug: string; name: string };
      member: { id: string; status: string; organizationId: string };
      permissions: string[];
    };

    createdUserIds.push(meBody.user.id);
    createdOrganizationIds.push(meBody.organization.id);

    expect(meBody.user.username).toBe(ownerUsername.toLowerCase());
    expect(meBody.user.email).toBe(`${ownerUsername.toLowerCase()}@local.wco.invalid`);
    expect(meBody.user.emailVerified).toBe(false);
    expect(meBody.member.status).toBe("active");
    expect(meBody.member.organizationId).toBe(meBody.organization.id);
    expect(meBody.permissions).toContain(PERMISSIONS.STAFF_MANAGE);

    const orgRoles = await db
      .select()
      .from(roles)
      .where(eq(roles.organizationId, meBody.organization.id));
    expect(orgRoles).toHaveLength(PRESET_ROLE_KEYS.length);
    const adminRole = orgRoles.find((role) => role.key === "administrator");
    expect(adminRole).toBeDefined();

    // Owner with manager permissions passes staff.manage guard
    const ownerStaffRouteResponse = await app.request(
      "http://localhost/api/v1/_test/staff-manage",
      {
        headers: { cookie: ownerCookie },
      },
    );
    expect(ownerStaffRouteResponse.status).toBe(200);

    // 3. Provision an administrator user in the same org via auth + memberRoles
    const adminUsername = `admin_${uniqueTag}`;
    const adminPassword = "AdminPassword123!";
    const adminUserId = `test-admin-${uniqueTag}`;
    createdUserIds.push(adminUserId);

    await db.insert(users).values({
      id: adminUserId,
      name: "Andriy Admin",
      email: `${adminUsername}@local.wco.invalid`,
      emailVerified: false,
      username: adminUsername,
      displayUsername: adminUsername,
      preferredLocale: "uk",
    });

    const passwordHash = await hashPassword(adminPassword);
    await db.insert(accounts).values({
      id: `acc-${uniqueTag}`,
      accountId: adminUserId,
      providerId: "credential",
      userId: adminUserId,
      password: passwordHash,
    });

    const [adminMember] = await db
      .insert(members)
      .values({
        organizationId: meBody.organization.id,
        userId: adminUserId,
        name: "Andriy Admin",
        hireDate: new Date().toISOString().slice(0, 10),
        status: "active",
      })
      .returning();

    await db.insert(memberRoles).values({
      organizationId: meBody.organization.id,
      memberId: adminMember!.id,
      roleId: adminRole!.id,
    });

    const adminSignInResponse = await app.request(
      "http://localhost/api/v1/auth/sign-in/username",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          username: adminUsername,
          password: adminPassword,
        }),
      },
    );
    expect(adminSignInResponse.status).toBe(200);
    const adminCookie = extractSessionCookieHeader(adminSignInResponse);

    const adminStaffRouteResponse = await app.request(
      "http://localhost/api/v1/_test/staff-manage",
      {
        headers: { cookie: adminCookie },
      },
    );
    expect(adminStaffRouteResponse.status).toBe(403);
    const forbiddenBody = (await adminStaffRouteResponse.json()) as {
      code: string;
    };
    expect(forbiddenBody.code).toBe(API_ERROR_CODES.FORBIDDEN);

    // 4. Cross-tenant POST /api/v1/warehouses/:otherOrgWarehouseId/ws-ticket -> 403 FORBIDDEN
    const [otherOrganization] = await db
      .insert(organizations)
      .values({
        name: "Other Tenant Org",
        slug: `other-org-${uniqueTag}`,
      })
      .returning();
    createdOrganizationIds.push(otherOrganization!.id);

    const [otherWarehouse] = await db
      .insert(warehouses)
      .values({
        organizationId: otherOrganization!.id,
        code: `WH-OTHER-${uniqueTag}`,
        name: "Other Warehouse",
      })
      .returning();

    const crossTenantResponse = await app.request(
      `http://localhost/api/v1/warehouses/${otherWarehouse!.id}/ws-ticket`,
      {
        method: "POST",
        headers: { cookie: ownerCookie },
      },
    );
    expect(crossTenantResponse.status).toBe(403);
    const crossTenantBody = (await crossTenantResponse.json()) as {
      code: string;
    };
    expect(crossTenantBody.code).toBe(API_ERROR_CODES.FORBIDDEN);

    // 5. Same-tenant ws-ticket succeeds, WarehouseHub consumes ticket once and rejects replay with 401
    const [ownWarehouse] = await db
      .insert(warehouses)
      .values({
        organizationId: meBody.organization.id,
        code: `WH-OWN-${uniqueTag}`,
        name: "Own Warehouse",
      })
      .returning();

    const ticketResponse = await app.request(
      `http://localhost/api/v1/warehouses/${ownWarehouse!.id}/ws-ticket`,
      {
        method: "POST",
        headers: { cookie: ownerCookie },
      },
    );
    expect(ticketResponse.status).toBe(200);
    const ticketBody = (await ticketResponse.json()) as {
      ticket: string;
      expiresAt: string;
      warehouseId: string;
    };
    expect(ticketBody.ticket).toBeTruthy();
    expect(ticketBody.warehouseId).toBe(ownWarehouse!.id);

    const hubEntry = harness.getOrCreateHub(ownWarehouse!.id);

    // Upgrade via the Hono app route (including browser Origin header) preserves 101 + webSocket untouched
    const firstWsResponse = await app.request(
      `http://localhost/api/v1/warehouses/${ownWarehouse!.id}/ws?ticket=${encodeURIComponent(ticketBody.ticket)}`,
      {
        headers: {
          upgrade: "websocket",
          origin: "http://localhost:3000",
        },
      },
    );
    expect(firstWsResponse.status).toBe(101);
    expect(
      (firstWsResponse as Response & { webSocket?: unknown }).webSocket,
    ).toBeDefined();
    expect(hubEntry.acceptedSockets).toHaveLength(1);

    // Broadcast delivers to accepted socket
    const delivered = hubEntry.hub.broadcast({
      type: "stock.moved",
      warehouseId: ownWarehouse!.id,
    });
    expect(delivered).toBe(1);
    expect(hubEntry.acceptedSockets[0]!.socket.sentMessages).toHaveLength(1);

    // Replay with same ticket via the Hono app route fails with 401 INVALID_WS_TICKET
    const replayWsResponse = await app.request(
      `http://localhost/api/v1/warehouses/${ownWarehouse!.id}/ws?ticket=${encodeURIComponent(ticketBody.ticket)}`,
      {
        headers: {
          upgrade: "websocket",
          origin: "http://localhost:3000",
        },
      },
    );
    expect(replayWsResponse.status).toBe(401);
    const replayBody = (await replayWsResponse.json()) as { code: string };
    expect(replayBody.code).toBe(API_ERROR_CODES.INVALID_WS_TICKET);

    // Regular API endpoints still emit expected CORS headers for allowed webOrigins
    const corsHealthResponse = await app.request(
      "http://localhost/api/v1/health",
      {
        headers: { origin: "http://localhost:3000" },
      },
    );
    expect(corsHealthResponse.status).toBe(200);
    expect(corsHealthResponse.headers.get("access-control-allow-origin")).toBe(
      "http://localhost:3000",
    );
    expect(
      corsHealthResponse.headers.get("access-control-allow-credentials"),
    ).toBe("true");

    // Missing ticket fails with 401 INVALID_WS_TICKET
    const missingTicketWsResponse = await hubEntry.hub.fetch(
      new Request("https://warehouse-hub.internal/ws", {
        headers: { upgrade: "websocket" },
      }),
    );
    expect(missingTicketWsResponse.status).toBe(401);

    // Expired ticket fails with 401 INVALID_WS_TICKET
    const expiredIssued = await hubEntry.hub.issueTicket({
      organizationId: meBody.organization.id,
      warehouseId: ownWarehouse!.id,
      userId: meBody.user.id,
    });
    const storedRecord = hubEntry.storageMap.get(
      `ticket:${expiredIssued.ticket}`,
    ) as { expiresAt: number };
    hubEntry.storageMap.set(`ticket:${expiredIssued.ticket}`, {
      ...storedRecord,
      expiresAt: Date.now() - 1000,
    });
    const expiredWsResponse = await hubEntry.hub.fetch(
      new Request(
        `https://warehouse-hub.internal/ws?ticket=${encodeURIComponent(expiredIssued.ticket)}`,
        {
          headers: { upgrade: "websocket" },
        },
      ),
    );
    expect(expiredWsResponse.status).toBe(401);

    // WebSocket ping/pong hibernation handler
    await hubEntry.hub.webSocketMessage(
      hubEntry.acceptedSockets[0]!.socket as unknown as WebSocket,
      "ping",
    );
    expect(hubEntry.acceptedSockets[0]!.socket.sentMessages).toContain("pong");

    // 6. Member warehouse restriction enforces 403 for unassigned warehouse in same org
    const [secondOwnWarehouse] = await db
      .insert(warehouses)
      .values({
        organizationId: meBody.organization.id,
        code: `WH-OWN-2-${uniqueTag}`,
        name: "Second Own Warehouse",
      })
      .returning();

    await db.insert(memberWarehouses).values({
      organizationId: meBody.organization.id,
      memberId: adminMember!.id,
      warehouseId: ownWarehouse!.id,
    });

    const assignedWarehouseTicketResponse = await app.request(
      `http://localhost/api/v1/warehouses/${ownWarehouse!.id}/ws-ticket`,
      {
        method: "POST",
        headers: { cookie: adminCookie },
      },
    );
    expect(assignedWarehouseTicketResponse.status).toBe(200);

    const unassignedWarehouseTicketResponse = await app.request(
      `http://localhost/api/v1/warehouses/${secondOwnWarehouse!.id}/ws-ticket`,
      {
        method: "POST",
        headers: { cookie: adminCookie },
      },
    );
    expect(unassignedWarehouseTicketResponse.status).toBe(403);
    expect(
      ((await unassignedWarehouseTicketResponse.json()) as { code: string }).code,
    ).toBe(API_ERROR_CODES.FORBIDDEN);

    // Invalid UUID warehouseId returns 400 VALIDATION_ERROR
    const invalidWarehouseIdResponse = await app.request(
      "http://localhost/api/v1/warehouses/not-a-uuid/ws-ticket",
      {
        method: "POST",
        headers: { cookie: ownerCookie },
      },
    );
    expect(invalidWarehouseIdResponse.status).toBe(400);
    expect(
      ((await invalidWarehouseIdResponse.json()) as { code: string }).code,
    ).toBe(API_ERROR_CODES.VALIDATION_ERROR);
  });

  it("POST /api/v1/auth/sign-up/email without email synthesizes placeholder email and provisions workspace", async () => {
    const uniqueTag = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const usernameValue = `eu_${uniqueTag}`;

    const signUpResponse = await app.request(
      "http://localhost/api/v1/auth/sign-up/email",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          username: usernameValue,
          password: "OwnerPassword123!",
          name: "Tarass Owner",
        }),
      },
    );
    expect(signUpResponse.status).toBe(200);

    const cookie = extractSessionCookieHeader(signUpResponse);
    const meResponse = await app.request("http://localhost/api/v1/me", {
      headers: { cookie },
    });
    expect(meResponse.status).toBe(200);
    const meBody = (await meResponse.json()) as {
      user: { id: string; email: string; emailVerified: boolean };
      organization: { id: string };
      permissions: string[];
    };

    createdUserIds.push(meBody.user.id);
    createdOrganizationIds.push(meBody.organization.id);

    expect(meBody.user.email).toBe(
      `${usernameValue.toLowerCase()}@local.wco.invalid`,
    );
    expect(meBody.user.emailVerified).toBe(false);
    expect(meBody.permissions).toContain(PERMISSIONS.STAFF_MANAGE);
  });

  it("normalizes leading and trailing whitespace on username during sign-up so username matches synthetic email", async () => {
    const uniqueTag = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const trimmedUsername = `trim_${uniqueTag}`;

    const signUpResponse = await app.request(
      "http://localhost/api/v1/auth/sign-up/username",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          username: `  ${trimmedUsername}  `,
          password: "OwnerPassword123!",
        }),
      },
    );
    expect(signUpResponse.status).toBe(200);

    const cookie = extractSessionCookieHeader(signUpResponse);
    const meResponse = await app.request("http://localhost/api/v1/me", {
      headers: { cookie },
    });
    expect(meResponse.status).toBe(200);
    const meBody = (await meResponse.json()) as {
      user: { id: string; username: string; name: string; email: string };
      organization: { id: string };
    };

    createdUserIds.push(meBody.user.id);
    createdOrganizationIds.push(meBody.organization.id);

    expect(meBody.user.username).toBe(trimmedUsername.toLowerCase());
    expect(meBody.user.name).toBe(trimmedUsername);
    expect(meBody.user.email).toBe(
      `${trimmedUsername.toLowerCase()}@local.wco.invalid`,
    );
  });

  it("cleans up unprovisioned user when workspace provisioning fails so retrying sign-up succeeds", async () => {
    const uniqueTag = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const retryUsername = `retry_${uniqueTag}`;

    const transactionSpy = vi
      .spyOn(db, "transaction")
      .mockRejectedValueOnce(new Error("Simulated subscription insert failure"));

    const failedSignUp = await app.request(
      "http://localhost/api/v1/auth/sign-up/username",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          username: retryUsername,
          password: "OwnerPassword123!",
          name: "Retry Owner",
        }),
      },
    );
    transactionSpy.mockRestore();

    expect(failedSignUp.status).toBeGreaterThanOrEqual(400);

    const orphanedUsers = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.username, retryUsername.toLowerCase()));
    expect(orphanedUsers).toHaveLength(0);

    const retrySignUp = await app.request(
      "http://localhost/api/v1/auth/sign-up/username",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          username: retryUsername,
          password: "OwnerPassword123!",
          name: "Retry Owner",
        }),
      },
    );
    expect(retrySignUp.status).toBe(200);

    const cookie = extractSessionCookieHeader(retrySignUp);
    const meResponse = await app.request("http://localhost/api/v1/me", {
      headers: { cookie },
    });
    expect(meResponse.status).toBe(200);
    const meBody = (await meResponse.json()) as {
      user: { id: string; username: string };
      organization: { id: string };
      permissions: string[];
    };

    createdUserIds.push(meBody.user.id);
    createdOrganizationIds.push(meBody.organization.id);

    expect(meBody.user.username).toBe(retryUsername.toLowerCase());
    expect(meBody.permissions).toContain(PERMISSIONS.STAFF_MANAGE);
  });
});
