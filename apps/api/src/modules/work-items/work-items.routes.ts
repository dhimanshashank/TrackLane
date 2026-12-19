import type { FastifyInstance } from "fastify";
import { stagesRoutes } from "../stages/stages.routes";
import { requireMembership } from "../workspaces/workspaces.guard";
import {
  createWorkItemSchema,
  listWorkItemsQuerySchema,
  updateWorkItemSchema,
  workItemParamsSchema,
} from "./work-items.schemas";
import * as itemService from "./work-items.service";

// Registered inside workspacesRoutes, so requireUser and the membership decoration are inherited.
export async function workItemsRoutes(app: FastifyInstance) {
  // Every route here has :workspaceId, so the guard covers the whole plugin.
  app.addHook("preHandler", requireMembership);

  app.post("/", async (request, reply) => {
    const body = createWorkItemSchema.parse(request.body);

    const item = await itemService.createWorkItem(
      app.db,
      request.membership!,
      request.user!.id,
      body,
    );

    return reply.code(201).send({ item });
  });

  app.get("/", async (request) => {
    const query = listWorkItemsQuerySchema.parse(request.query);

    return itemService.listWorkItems(app.db, request.membership!, query);
  });

  app.get("/:number", async (request) => {
    const { number } = workItemParamsSchema.parse(request.params);

    const item = await itemService.getWorkItem(app.db, request.membership!, number);

    return { item };
  });

  app.patch("/:number", async (request) => {
    const { number } = workItemParamsSchema.parse(request.params);
    const patch = updateWorkItemSchema.parse(request.body);

    const item = await itemService.updateWorkItem(
      app.db,
      request.membership!,
      request.user!.id,
      number,
      patch,
    );

    return { item };
  });

  app.register(stagesRoutes, { prefix: "/:number/stages" });
}
