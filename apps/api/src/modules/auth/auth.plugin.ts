import fp from "fastify-plugin";
import type { FastifyInstance, FastifyRequest } from "fastify";
import * as authService from "./auth.service";
import type { PublicUser } from "./auth.repository";
import { unauthorized } from "../../lib/errors";
import { SESSION_COOKIE } from "./session-token";

declare module "fastify" {
  interface FastifyRequest {
    user: PublicUser | null;
  }
}

async function authContext(app: FastifyInstance) {
  app.decorateRequest("user", null);

  app.addHook("onRequest", async (request) => {
    const token = request.cookies[SESSION_COOKIE];

    if (!token) {
      return;
    }

    request.user = await authService.getUserBySessionToken(app.db, token);
  });
}

export const authContextPlugin = fp(authContext, { name: "auth-context" });

export async function requireUser(request: FastifyRequest) {
  if (!request.user) throw unauthorized("Login required", "UNAUTHENTICATED");
}
