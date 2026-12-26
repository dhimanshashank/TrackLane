import type { FastifyInstance, FastifyReply } from "fastify";
import { changePasswordSchema, loginSchema, signupSchema, updateMeSchema } from "./auth.schemas";
import * as authService from "./auth.service";
import { SESSION_COOKIE, SESSION_TTL_SECONDS } from "./session-token";
import { requireUser } from "./auth.plugin";

// Per client IP address. Guessing a password needs many tries; a person needs a few.
const LOGIN_LIMIT = { max: 10, timeWindow: "1 minute" };
const SIGNUP_LIMIT = { max: 10, timeWindow: "1 hour" };

// Without maxAge the browser forgets the cookie when it closes.
export function setSessionCookie(reply: FastifyReply, token: string, persistent: boolean) {
  reply.setCookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    ...(persistent ? { maxAge: SESSION_TTL_SECONDS } : {}),
  });
}

export async function authRoutes(app: FastifyInstance) {
  app.post("/signup", { config: { rateLimit: SIGNUP_LIMIT } }, async (request, reply) => {
    const body = signupSchema.parse(request.body);

    const { user, token } = await authService.signup(app.db, body, {
      userAgent: request.headers["user-agent"] ?? null,
      ip: request.ip,
    });

    setSessionCookie(reply, token, true);
    return reply.code(201).send({ user });
  });

  app.post("/login", { config: { rateLimit: LOGIN_LIMIT } }, async (request, reply) => {
    const body = loginSchema.parse(request.body);

    const { user, token } = await authService.login(app.db, body, {
      userAgent: request.headers["user-agent"] ?? null,
      ip: request.ip,
    });

    setSessionCookie(reply, token, body.stay_signed_in);
    return reply.code(200).send({ user });
  });

  app.post("/logout", async (request, reply) => {
    const token = request.cookies[SESSION_COOKIE];

    if (token) await authService.logout(app.db, token);
    reply.clearCookie(SESSION_COOKIE, { path: "/" });
    return reply.code(204).send();
  });

  // The question "who am I?" has an answer for a visitor too, so this is not a 401.
  app.get("/me", async (request) => {
    return { user: request.user };
  });

  app.patch("/me", { preHandler: requireUser }, async (request) => {
    const patch = updateMeSchema.parse(request.body);

    return { user: await authService.updateMe(app.db, request.user!.id, patch) };
  });

  app.post(
    "/password",
    { preHandler: requireUser, config: { rateLimit: LOGIN_LIMIT } },
    async (request) => {
      const body = changePasswordSchema.parse(request.body);

      return authService.changePassword(
        app.db,
        request.user!.id,
        request.cookies[SESSION_COOKIE]!,
        body,
      );
    },
  );

  app.get("/sessions", { preHandler: requireUser }, async (request) => {
    return {
      sessions: await authService.listSessions(
        app.db,
        request.user!.id,
        request.cookies[SESSION_COOKIE]!,
      ),
    };
  });

  app.delete("/sessions/others", { preHandler: requireUser }, async (request) => {
    return authService.signOutOtherDevices(
      app.db,
      request.user!.id,
      request.cookies[SESSION_COOKIE]!,
    );
  });
}
