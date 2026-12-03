import { defaultCache } from "@serwist/next/worker";
import { NetworkOnly, type RuntimeCaching } from "serwist";

/**
 * Returns true for all `/api/*` pathnames so authenticated, session, health,
 * and tenant responses are never stored in or served from the offline cache.
 */
export function isUncachedApiPathname(pathname: string): boolean {
  return pathname === "/api" || pathname.startsWith("/api/");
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
