import type { FastifyInstance } from "fastify";
import { requireUser } from "../auth/auth.plugin";
import { requireMembership } from "./workspaces.guard";
import * as workspaceRepo from "./workspaces.repository";
import { updateWorkspaceSchema } from "./workspaces.schemas";
import * as workspaceService from "./workspaces.service";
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

  app.patch("/:workspaceId", { preHandler: requireMembership }, async (request) => {
    const patch = updateWorkspaceSchema.parse(request.body);

    const workspace = await workspaceService.updateWorkspace(
      app.db,
      request.membership!,
      request.user!.id,
      patch,
    );

    return { workspace };
  });

  app.register(workItemsRoutes, { prefix: "/:workspaceId/items" });
}
