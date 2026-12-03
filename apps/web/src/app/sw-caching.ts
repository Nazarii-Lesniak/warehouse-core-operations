import { defaultCache } from "@serwist/next/worker";
import { NetworkOnly, type RuntimeCaching } from "serwist";

/**
 * Returns true for API pathnames whose GET responses must never be cached
 * by the service worker (`/api/v1/auth/*` and `/api/v1/health`).
 */
export function isUncachedApiPathname(pathname: string): boolean {
  return pathname.startsWith("/api/v1/auth/") || pathname === "/api/v1/health";
}

/**
 * Prepends a NetworkOnly runtime caching entry for auth/session/OAuth and
 * health routes ahead of Serwist's `defaultCache`.
 */
export function buildRuntimeCaching(
  baseCache: ReadonlyArray<RuntimeCaching> = defaultCache,
): RuntimeCaching[] {
  return [
    {
      matcher: ({ url }) => isUncachedApiPathname(url.pathname),
      method: "GET",
      handler: new NetworkOnly(),
    },
    ...baseCache,
  ];
}
