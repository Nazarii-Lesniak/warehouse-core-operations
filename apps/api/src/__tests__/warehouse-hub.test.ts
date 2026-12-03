import { API_ERROR_CODES } from "@wco/shared";
import { describe, expect, it } from "vitest";
import { WarehouseHub } from "../durable-objects/warehouse-hub";

function createHubForUnitTest(): WarehouseHub {
  const storageMap = new Map<string, unknown>();
  const state = {
    id: {
      toString: () => "wh-unit-test",
      equals: () => false,
      name: "wh-unit-test",
    } as unknown as DurableObjectId,
    storage: {
      get: async <T = unknown>(key: string) =>
        storageMap.get(key) as T | undefined,
      put: async <T>(key: string, value: T) => {
        storageMap.set(key, value);
      },
      delete: async (key: string) => storageMap.delete(key),
    } as unknown as DurableObjectStorage,
    blockConcurrencyWhile: async <T>(callback: () => Promise<T>) => callback(),
    acceptWebSocket: () => {},
    getWebSockets: () => [],
    waitUntil: () => {},
  } as unknown as DurableObjectState;

  return new WarehouseHub(state, {
    DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/wco",
    BETTER_AUTH_SECRET: "test-secret-minimum-32-characters-long",
    WAREHOUSE_HUB: {} as DurableObjectNamespace,
  });
}

describe("WarehouseHub ticket TTL validation and fallback", () => {
  it("falls back to default 60s TTL when issueTicket receives non-finite ttlSeconds", async () => {
    const hub = createHubForUnitTest();

    for (const invalidTtl of [
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
    ]) {
      const beforeMs = Date.now();
      const issued = await hub.issueTicket({
        organizationId: "org-1",
        warehouseId: "wh-1",
        userId: "user-1",
        ttlSeconds: invalidTtl,
      });

      const expiresAtMs = Date.parse(issued.expiresAt);
      expect(Number.isFinite(expiresAtMs)).toBe(true);
      expect(expiresAtMs).toBeGreaterThanOrEqual(beforeMs + 59_000);
      expect(expiresAtMs).toBeLessThanOrEqual(Date.now() + 61_000);
    }
  });

  it("rejects non-finite or non-numeric ttlSeconds on POST /internal/tickets with 400 VALIDATION_ERROR", async () => {
    const hub = createHubForUnitTest();

    for (const invalidTtl of ["60", null, {}, true]) {
      const response = await hub.fetch(
        new Request("https://warehouse-hub.internal/internal/tickets", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            organizationId: "org-1",
            warehouseId: "wh-1",
            userId: "user-1",
            ttlSeconds: invalidTtl,
          }),
        }),
      );

      expect(response.status).toBe(400);
      const body = (await response.json()) as { code: string; message: string };
      expect(body.code).toBe(API_ERROR_CODES.VALIDATION_ERROR);
    }

    const validResponse = await hub.fetch(
      new Request("https://warehouse-hub.internal/internal/tickets", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          organizationId: "org-1",
          warehouseId: "wh-1",
          userId: "user-1",
          ttlSeconds: 30,
        }),
      }),
    );
    expect(validResponse.status).toBe(201);
  });
});
