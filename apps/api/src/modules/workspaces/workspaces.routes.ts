import type { FastifyInstance } from "fastify";
import { requireUser } from "../auth/auth.plugin";
import { requireMembership } from "./workspaces.guard";
import * as workspaceRepo from "./workspaces.repository";
import { workItemsRoutes } from "../work-items/work-items.routes";

export async function workspacesRoutes(app: FastifyInstance) {
  app.decorateRequest("membership", null);

  app.addHook("preHandler", requireUser);

  app.get("/", async (request) => {
    return {
      workspaces: await workspaceRepo.listWorkspacesForUser(app.db, request.user!.id),
    };
  });

  app.get("/:workspaceId", { preHandler: requireMembership }, async (request) => {
    return { workspace: request.membership };
  });

  app.register(workItemsRoutes, { prefix: "/:workspaceId/items" });
}
