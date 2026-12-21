import type { FastifyInstance } from "fastify";
import * as authRepo from "./auth.repository";

const CLEANUP_INTERVAL_MS = 60 * 60 * 1000;

// Expired sessions can't be used, but their rows would stay for ever. Call before listen().
export function scheduleSessionCleanup(app: FastifyInstance) {
  const run = async () => {
    try {
      const deleted = await authRepo.deleteExpiredSessions(app.db);
      app.log.info({ deleted }, "expired sessions removed");
    } catch (error) {
      // A failed cleanup must not stop the server; the next run tries again.
      app.log.error({ err: error }, "session cleanup failed");
    }
  };

  let timer: NodeJS.Timeout | undefined;
  app.addHook("onReady", async () => {
    void run();
    timer = setInterval(run, CLEANUP_INTERVAL_MS);
    timer.unref();
  });
  app.addHook("onClose", async () => clearInterval(timer));
}
