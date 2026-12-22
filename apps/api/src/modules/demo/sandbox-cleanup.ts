import type { FastifyInstance } from "fastify";
import { deleteExpiredSandboxes } from "./sandbox";

const CLEANUP_INTERVAL_MS = 60 * 60 * 1000;

// Same shape as scheduleSessionCleanup. Call before listen().
export function scheduleSandboxCleanup(app: FastifyInstance) {
  const run = async () => {
    try {
      const deleted = await deleteExpiredSandboxes(app.db);
      if (deleted > 0) app.log.info({ deleted }, "expired demo sandboxes removed");
    } catch (error) {
      app.log.error({ err: error }, "sandbox cleanup failed");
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
