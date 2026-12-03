export interface WorkerBindings {
  readonly DATABASE_URL: string;
  readonly BETTER_AUTH_SECRET: string;
  readonly BETTER_AUTH_URL?: string;
  readonly WEB_ORIGIN?: string;
  readonly GOOGLE_CLIENT_ID?: string;
  readonly GOOGLE_CLIENT_SECRET?: string;
  readonly WAREHOUSE_HUB: DurableObjectNamespace;
}

export interface ResolvedWorkerConfig {
  readonly databaseUrl: string;
  readonly betterAuthSecret: string;
  readonly betterAuthUrl: string;
  readonly trustedOrigins: string[];
  readonly googleClientId?: string;
  readonly googleClientSecret?: string;
}

function parseOrigins(rawOrigins: string | undefined): string[] {
  if (!rawOrigins) {
    return [];
  }
  return rawOrigins
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}

/**
 * Validates and normalizes Cloudflare Worker runtime bindings into explicit API config.
 */
export function resolveWorkerConfig(env: WorkerBindings): ResolvedWorkerConfig {
  const databaseUrl = env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new Error("Missing required environment binding: DATABASE_URL");
  }

  const betterAuthSecret = env.BETTER_AUTH_SECRET?.trim();
  if (!betterAuthSecret) {
    throw new Error("Missing required environment binding: BETTER_AUTH_SECRET");
  }

  const betterAuthUrl =
    env.BETTER_AUTH_URL?.trim() || "http://localhost:8787";
  const parsedAuthOrigin = new URL(betterAuthUrl).origin;
  const configuredWebOrigins = parseOrigins(env.WEB_ORIGIN);
  const webOrigins =
    configuredWebOrigins.length > 0
      ? configuredWebOrigins
      : ["http://localhost:3000"];

  const trustedOrigins = Array.from(
    new Set([parsedAuthOrigin, ...webOrigins]),
  );

  const googleClientId = env.GOOGLE_CLIENT_ID?.trim() || undefined;
  const googleClientSecret = env.GOOGLE_CLIENT_SECRET?.trim() || undefined;

  return {
    databaseUrl,
    betterAuthSecret,
    betterAuthUrl,
    trustedOrigins,
    googleClientId,
    googleClientSecret,
  };
}
