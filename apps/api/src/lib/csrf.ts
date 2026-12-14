import fp from "fastify-plugin";
import type { FastifyInstance } from "fastify";
import { forbidden } from "./errors";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export interface RequestSignals {
  method: string;
  origin: string | undefined;
  secFetchSite: string | undefined;
}

export function isCrossOriginRequest(req: RequestSignals, trustedOrigin: string): boolean {
  if (SAFE_METHODS.has(req.method)) return false;
  if (req.origin === trustedOrigin) return false;

  if (req.secFetchSite !== undefined) {
    return !(req.secFetchSite === "same-origin" || req.secFetchSite === "none");
  }

  if (req.origin === undefined) return false;

  return true;
}

interface CsrfOptions {
  trustedOrigin: string;
}

async function csrf(app: FastifyInstance, opts: CsrfOptions) {
  app.addHook("onRequest", async (request) => {
    const blocked = isCrossOriginRequest(
      {
        method: request.method,
        origin: request.headers.origin,
        secFetchSite: request.headers["sec-fetch-site"],
      },
      opts.trustedOrigin,
    );

    if (blocked) {
      throw forbidden("Cross-origin request blocked", "CSRF_ORIGIN_MISMATCH");
    }
  });
}

export const csrfPlugin = fp<CsrfOptions>(csrf, { name: "csrf" });
