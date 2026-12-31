import { createHash, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import type { FastifyInstance } from "fastify";
import fp from "fastify-plugin";

interface ClientIpOptions {
  secret: string | undefined;
}

const digest = (value: string) => createHash("sha256").update(value).digest();

// The host of the web app forwards /api to us, so request.ip is the host's address and all
// visitors would share one rate limit. The host also sends the visitor's address, but anyone can
// send that header straight to the API. So we believe it only next to the secret we share.
async function clientIp(app: FastifyInstance, { secret }: ClientIpOptions) {
  if (!secret) return;
  const expected = digest(secret);

  app.addHook("onRequest", async (request) => {
    const sent = request.headers["x-origin-secret"];
    const forwarded = request.headers["x-forwarded-for"];
    if (typeof sent !== "string" || typeof forwarded !== "string") return;
    // The host puts the visitor first. Each proxy after it adds its own address at the end.
    const address = forwarded.split(",")[0]!.trim();
    // Digests have equal lengths, which timingSafeEqual needs.
    if (!timingSafeEqual(digest(sent), expected) || !isIP(address)) return;

    Object.defineProperty(request, "ip", { value: address });
  });
}

export const clientIpPlugin = fp<ClientIpOptions>(clientIp, { name: "client-ip" });
