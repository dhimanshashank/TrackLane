import type { FastifyInstance } from "fastify";
import { workItemParamsSchema } from "../work-items/work-items.schemas";
import {
  iterationParamsSchema,
  startIterationSchema,
  updateIterationSchema,
} from "./iterations.schemas";
import * as iterationService from "./iterations.service";

export async function iterationsRoutes(app: FastifyInstance) {
  app.post("/", async (request, reply) => {
    const { number } = workItemParamsSchema.parse(request.params);
    const body = startIterationSchema.parse(request.body);

    const iteration = await iterationService.startIteration(
      app.db,
      request.membership!,
      request.user!.id,
      number,
      body,
    );

    return reply.code(201).send({ iteration });
  });

  app.patch("/:position", async (request) => {
    const { number, position } = iterationParamsSchema.parse(request.params);
    const body = updateIterationSchema.parse(request.body);

    const iteration = await iterationService.updateIteration(
      app.db,
      request.membership!,
      request.user!.id,
      number,
      position,
      body,
    );

    return { iteration };
  });
}
