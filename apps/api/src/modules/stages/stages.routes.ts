import type { FastifyInstance } from "fastify";
import { workItemParamsSchema } from "../work-items/work-items.schemas";
import { addStageSchema, stageParamsSchema, updateStageSchema } from "./stages.schemas";
import * as stageService from "./stages.service";

// Registered inside workItemsRoutes, so requireUser and requireMembership are inherited.
export async function stagesRoutes(app: FastifyInstance) {
  app.post("/", async (request, reply) => {
    const { number } = workItemParamsSchema.parse(request.params);
    const body = addStageSchema.parse(request.body);

    const stage = await stageService.addStage(
      app.db,
      request.membership!,
      request.user!.id,
      number,
      body,
    );

    return reply.code(201).send({ stage });
  });

  app.patch("/:stageId", async (request) => {
    const { number, stageId } = stageParamsSchema.parse(request.params);
    const patch = updateStageSchema.parse(request.body);

    const stage = await stageService.updateStage(
      app.db,
      request.membership!,
      request.user!.id,
      number,
      stageId,
      patch,
    );

    return { stage };
  });
}
