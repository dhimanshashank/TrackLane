import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1024).max(65535).default(3000),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  DATABASE_URL: z.url(),
  REDIS_URL: z.url(),
  WEB_ORIGIN: z.url().transform((u) => new URL(u).origin),
  // Addresses of the reverse proxies in front of the API, for example "loopback" or
  // "10.0.0.0/8". Without it, every request seems to come from the proxy, so all users would
  // share one rate limit. Fastify doesn't accept a hop count: a client could fake it.
  TRUSTED_PROXIES: z.string().trim().min(1).optional(),
  // The host of the web app sends this with every request it forwards. Only then do we believe the
  // visitor's address that comes with it.
  ORIGIN_SECRET: z.string().min(32).optional(),
  // "true" turns on POST /demo/sandbox: a private copy of the demo data for each visitor.
  DEMO_SANDBOX: z.stringbool().optional(),
});

const result = envSchema.safeParse(process.env);

if (!result.success) {
  console.error("Invalid environment configuration:");
  console.error(z.prettifyError(result.error));
  process.exit(1);
}

export const config = result.data;
export type Config = z.infer<typeof envSchema>;
