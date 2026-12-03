import { createDb } from "@wco/db";
import { createApp } from "./app";
import { WarehouseHub } from "./durable-objects/warehouse-hub";
import { resolveWorkerConfig, type WorkerBindings } from "./env";
import { createAuth } from "./modules/auth/auth";

export { WarehouseHub };

export default {
  async fetch(
    request: Request,
    env: WorkerBindings,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const config = resolveWorkerConfig(env);
    const dbClient = createDb(config.databaseUrl, "neon-ws");

    try {
      const auth = createAuth({
        db: dbClient.db,
        secret: config.betterAuthSecret,
        baseUrl: config.betterAuthUrl,
        trustedOrigins: config.trustedOrigins,
        googleClientId: config.googleClientId,
        googleClientSecret: config.googleClientSecret,
      });

      const app = createApp({
        db: dbClient.db,
        auth,
        warehouseHub: env.WAREHOUSE_HUB,
        webOrigins: config.trustedOrigins,
      });

      return await app.fetch(request, env, ctx);
    } finally {
      ctx.waitUntil(dbClient.close());
    }
  },

  async scheduled(
    controller: ScheduledController,
    env: WorkerBindings,
    ctx: ExecutionContext,
  ): Promise<void> {
    // Scheduled nightly demo reset & storage guard stub (expanded in later stories).
    ctx.waitUntil(
      Promise.resolve().then(() => {
        console.info("Scheduled cron trigger executed", {
          cron: controller.cron,
          scheduledTime: new Date(controller.scheduledTime).toISOString(),
          hasDatabaseUrl: Boolean(env.DATABASE_URL),
        });
      }),
    );
  },
};
