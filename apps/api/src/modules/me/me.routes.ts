import type { FastifyInstance } from "fastify";
import { requireUser } from "../auth/auth.plugin";
import * as meService from "./me.service";

export async function meRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireUser);

  app.get("/activity", async (request) => {
    return meService.getActivity(app.db, request.user!.id);
  });
}
