import type { FastifyInstance, FastifyReply } from "fastify";
import { loginSchema, signupSchema } from "./auth.schemas";
import * as authService from "./auth.service";
import { SESSION_COOKIE, SESSION_TTL_SECONDS } from "./session-token";
import { requireUser } from "./auth.plugin";

// Per client IP address. Guessing a password needs many tries; a person needs a few.
const LOGIN_LIMIT = { max: 10, timeWindow: "1 minute" };
const SIGNUP_LIMIT = { max: 10, timeWindow: "1 hour" };

// Without maxAge the browser forgets the cookie when it closes.
function setSessionCookie(reply: FastifyReply, token: string, persistent: boolean) {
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

  app.get("/me", { preHandler: requireUser }, async (request) => {
    return { user: request.user };
  });
}
