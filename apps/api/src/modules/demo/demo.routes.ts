import type { FastifyInstance } from "fastify";
import { setSessionCookie } from "../auth/auth.routes";
import { createSandbox } from "./sandbox";

// A visitor can start a few demos an hour, not hundreds. Each one writes about 100 rows.
const SANDBOX_LIMIT = { max: 5, timeWindow: "1 hour" };

export async function demoRoutes(app: FastifyInstance) {
  app.post("/sandbox", { config: { rateLimit: SANDBOX_LIMIT } }, async (request, reply) => {
    const { user, workspace, token } = await createSandbox(app.db, {
      userAgent: request.headers["user-agent"] ?? null,
      ip: request.ip,
    });

    // Not persistent: closing the browser ends the demo.
    setSessionCookie(reply, token, false);
    return reply.code(201).send({ user, workspace });
  });
}
