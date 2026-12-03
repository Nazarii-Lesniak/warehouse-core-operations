import type { RouteMatchCallback } from "serwist";
import { afterEach, describe, expect, it, vi } from "vitest";

type MatchOptions = Parameters<RouteMatchCallback>[0];

function createMatchOptions(pathname: string): MatchOptions {
  const url = new URL(`https://wco.example.com${pathname}`);
  return {
    event: {} as MatchOptions["event"],
    request: new Request(url.toString(), { method: "GET" }),
    sameOrigin: true,
    url,
  };
}

describe("service worker runtimeCaching configuration", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("prepends NetworkOnly for /api/v1/auth/* and /api/v1/health ahead of production defaultCache", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.resetModules();

    const { NetworkOnly } = await import("serwist");
    const { defaultCache } = await import("@serwist/next/worker");
    const { buildRuntimeCaching } = await import("./sw-caching");

    const runtimeCaching = buildRuntimeCaching();

    expect(runtimeCaching.length).toBe(defaultCache.length + 1);
    expect(runtimeCaching.slice(1)).toEqual(defaultCache);

    const uncachedApiRule = runtimeCaching[0];
    expect(uncachedApiRule).toBeDefined();
    expect(uncachedApiRule?.method).toBe("GET");
    expect(uncachedApiRule?.handler).toBeInstanceOf(NetworkOnly);

    const matcher = uncachedApiRule?.matcher;
    expect(typeof matcher).toBe("function");
    if (typeof matcher !== "function") {
      throw new Error("Expected uncached API rule matcher to be a function");
    }

    expect(matcher(createMatchOptions("/api/v1/auth/get-session"))).toBe(true);
    expect(matcher(createMatchOptions("/api/v1/auth/callback/google"))).toBe(
      true,
    );
    expect(matcher(createMatchOptions("/api/v1/auth/"))).toBe(true);
    expect(matcher(createMatchOptions("/api/v1/health"))).toBe(true);

    expect(matcher(createMatchOptions("/api/v1/health/details"))).toBe(false);
    expect(matcher(createMatchOptions("/api/v1/me"))).toBe(false);
    expect(
      matcher(createMatchOptions("/api/v1/warehouses/123/ws-ticket")),
    ).toBe(false);
    expect(matcher(createMatchOptions("/en"))).toBe(false);
  });

  it("keeps the NetworkOnly rule first even outside production", async () => {
    const { NetworkOnly } = await import("serwist");
    const { defaultCache } = await import("@serwist/next/worker");
    const { buildRuntimeCaching } = await import("./sw-caching");

    const runtimeCaching = buildRuntimeCaching();

    expect(runtimeCaching.length).toBe(defaultCache.length + 1);
    expect(runtimeCaching[0]?.method).toBe("GET");
    expect(runtimeCaching[0]?.handler).toBeInstanceOf(NetworkOnly);
    expect(runtimeCaching.slice(1)).toEqual(defaultCache);
  });
});
