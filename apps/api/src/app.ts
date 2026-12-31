import Fastify, { type FastifyError } from "fastify";
import type { Config } from "./config";
import { describeDbError, mapDbError } from "./lib/db-errors";
import { HttpError, tooManyRequests } from "./lib/errors";
import { healthRoutes } from "./routes/health";
import type { Database } from "@tracklane/db";
import { authRoutes } from "./modules/auth/auth.routes";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import type { Redis } from "ioredis";
import { z } from "zod";
import { authContextPlugin } from "./modules/auth/auth.plugin";
import { csrfPlugin } from "./lib/csrf";
import { demoRoutes } from "./modules/demo/demo.routes";
import { meRoutes } from "./modules/me/me.routes";
import { workspacesRoutes } from "./modules/workspaces/workspaces.routes";
import { clientIpPlugin } from "./lib/client-ip";

declare module "fastify" {
  interface FastifyInstance {
    db: Database;
  }
}

export interface AppDependencies {
  db: Database;
  // server.ts always passes this. Most tests leave it out, because they sign up many users.
  rateLimit?: { redis: Redis; namespace?: string };
}

export function buildApp(config: Config, { db, rateLimit: limits }: AppDependencies) {
  const app = Fastify({
    trustProxy: config.TRUSTED_PROXIES ?? false,
    logger:
      config.NODE_ENV === "development"
        ? {
            level: config.LOG_LEVEL,
            transport: {
              target: "pino-pretty",
              options: { translateTime: "SYS:HH:MM:ss", ignore: "pid,hostname" },
            },
          }
        : { level: config.LOG_LEVEL },
  });

  app.decorate("db", db);

  app.addHook("onClose", async () => {
    await db.destroy();
  });

  app.setErrorHandler((error: FastifyError, request, reply) => {
    // Errors we threw on purpose
    if (error instanceof HttpError) {
      return reply.code(error.statusCode).send({
        error: { code: error.code, message: error.message },
      });
    }

    // Request body failed a Zod schema (schema.parse in a route)
    if (error instanceof z.ZodError) {
      return reply.code(400).send({
        error: {
          code: "VALIDATION_ERROR",
          message: "Request failed validation",
          details: z.flattenError(error),
        },
      });
    }

    // Request failed Fastify's own schema validation
    if (error.validation) {
      return reply.code(400).send({
        error: {
          code: "VALIDATION_ERROR",
          message: "Request failed validation",
          details: error.validation,
        },
      });
    }

    // Fastify's own client errors
    if (error.statusCode && error.statusCode >= 400 && error.statusCode < 500) {
      return reply
        .code(error.statusCode)
        .send({ error: { code: "BAD_REQUEST", message: error.message } });
    }

    // Postgres rejected the data. Log which rule fired; the client gets a generic message.
    const dbError = mapDbError(error);
    if (dbError) {
      request.log.warn({ db: describeDbError(error) }, "database rejected the request");
      return reply
        .code(dbError.statusCode)
        .send({ error: { code: dbError.code, message: dbError.message } });
    }

    request.log.error({ err: error }, "unhandled error");
    return reply
      .code(500)
      .send({ error: { code: "INTERNAL_SERVER_ERROR", message: "Internal server error" } });
  });

  app.setNotFoundHandler((request, reply) => {
    return reply.code(404).send({
      error: { code: "NOT_FOUND", message: `Route ${request.method} ${request.url} not found` },
    });
  });

  // Cookie plugin first: it adds reply.setCookie and request.cookies, which the auth routes use.
  app.register(cookie);
  // Registered before the routes; only routes with `config.rateLimit` are limited.
  if (limits) {
    app.register(rateLimit, {
      global: false,
      redis: limits.redis,
      nameSpace: limits.namespace ?? "tracklane-limit-",
      // Redis down: let people log in, rather than lock everyone out.
      skipOnError: true,
      errorResponseBuilder: () => tooManyRequests("Too many attempts. Try again later."),
    });
    app.addHook("onClose", async () => limits.redis.disconnect());
  }
  app.register(csrfPlugin, { trustedOrigin: config.WEB_ORIGIN });
  app.register(authContextPlugin);
  app.register(clientIpPlugin, { secret: config.ORIGIN_SECRET });
  app.register(healthRoutes);
  app.register(authRoutes, { prefix: "/auth" });
  if (config.DEMO_SANDBOX) app.register(demoRoutes, { prefix: "/demo" });
  app.register(meRoutes, { prefix: "/me" });
  app.register(workspacesRoutes, { prefix: "/workspaces" });

  return app;
}
