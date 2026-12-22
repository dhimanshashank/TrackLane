import { config } from "./config";
import { buildApp } from "./app";
import { createDb } from "@tracklane/db";
import { createRedis } from "./lib/redis";
import { scheduleSessionCleanup } from "./modules/auth/session-cleanup";
import { scheduleSandboxCleanup } from "./modules/demo/sandbox-cleanup";

// Wait for In-flight requests
const SHUTDOWN_TIMEOUT_MS = 10_000;

const db = createDb(config.DATABASE_URL);
const redis = createRedis(config.REDIS_URL, (error) =>
  app.log.warn({ err: error }, "redis is unavailable; rate limits are off"),
);
const app = buildApp(config, { db, rateLimit: { redis } });
scheduleSessionCleanup(app);
if (config.DEMO_SANDBOX) scheduleSandboxCleanup(app);

try {
  await app.listen({ port: config.PORT, host: "0.0.0.0" });
} catch (error) {
  app.log.error(error, "Failed to start the server");
  process.exit(1);
}

// Gracefully shutdown the server
let shuttingDown = false;

async function shutdown(signal: NodeJS.Signals) {
  if (shuttingDown) return;
  shuttingDown = true;

  app.log.info({ signal }, "shutting down");

  const forceExit = setTimeout(() => {
    app.log.error("shutdown timed out, forcing exit");
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);
  forceExit.unref();

  try {
    await app.close();
    app.log.info("server closed");
    process.exit(0);
  } catch (error) {
    app.log.error(error, "error during shutdown");
    process.exit(1);
  }
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
