import type { FastifyInstance } from "fastify";
import { entriesRoutes } from "../entries/entries.routes";
import { gitRefsRoutes } from "../git-refs/git-refs.routes";
import { iterationsRoutes } from "../iterations/iterations.routes";
import { recordRoutes } from "../record/record.routes";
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

  // A fixed path wins over "/:number", so "counts" is never read as an item number.
  app.get("/counts", async (request) => {
    return itemService.countWorkItems(app.db, request.membership!);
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
  app.register(entriesRoutes, { prefix: "/:number/entries" });
  app.register(gitRefsRoutes, { prefix: "/:number/git-refs" });
  app.register(iterationsRoutes, { prefix: "/:number/iterations" });
  app.register(recordRoutes, { prefix: "/:number" });
}
