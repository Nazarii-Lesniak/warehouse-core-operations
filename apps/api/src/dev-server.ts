import { serve } from "@hono/node-server";
import { createDb } from "@wco/db";
import { DEFAULT_LOCAL_DATABASE_URL, loadWorkspaceEnv } from "@wco/db/env";
import { createApp } from "./app";
import { createLocalWarehouseHubNamespace } from "./durable-objects/warehouse-hub";
import { createAuth } from "./modules/auth/auth";

loadWorkspaceEnv();

const port = Number(process.env.PORT ?? 8787);
const hostname = "127.0.0.1";

const databaseUrl = process.env.DATABASE_URL ?? DEFAULT_LOCAL_DATABASE_URL;
const betterAuthSecret =
  process.env.BETTER_AUTH_SECRET ??
  "local-dev-better-auth-secret-replace-in-production-32bytes";
const betterAuthUrl =
  process.env.BETTER_AUTH_URL ?? `http://localhost:${port}`;
const webOrigins = (process.env.WEB_ORIGIN ?? "http://localhost:3000")
  .split(",")
  .map((origin) => origin.trim())
  .filter((origin) => origin.length > 0);

const trustedOrigins = Array.from(
  new Set([
    ...webOrigins,
    `http://localhost:${port}`,
    `http://127.0.0.1:${port}`,
    "http://localhost:3000",
    "http://127.0.0.1:3000",
  ]),
);

const dbClient = createDb(databaseUrl, "node");
const auth = createAuth({
  db: dbClient.db,
  secret: betterAuthSecret,
  baseUrl: betterAuthUrl,
  trustedOrigins,
  googleClientId: process.env.GOOGLE_CLIENT_ID || undefined,
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || undefined,
});

const warehouseHub = createLocalWarehouseHubNamespace({
  DATABASE_URL: databaseUrl,
  BETTER_AUTH_SECRET: betterAuthSecret,
  BETTER_AUTH_URL: betterAuthUrl,
  WEB_ORIGIN: webOrigins.join(","),
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
});

const app = createApp({
  db: dbClient.db,
  auth,
  warehouseHub,
  webOrigins: trustedOrigins,
});

const server = serve(
  {
    fetch: app.fetch,
    port,
    hostname,
  },
  (info) => {
    console.info(`@wco/api Node dev server listening on http://${info.address}:${info.port}`);
  },
);

function shutdown() {
  server.close(() => {
    void dbClient.close().finally(() => {
      process.exit(0);
    });
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
