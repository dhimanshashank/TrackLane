import type { FastifyInstance } from "fastify";
import { workItemParamsSchema } from "../work-items/work-items.schemas";
import { addEntrySchema, entryParamsSchema, updateEntrySchema } from "./entries.schemas";
import * as entryService from "./entries.service";

export async function entriesRoutes(app: FastifyInstance) {
  app.post("/", async (request, reply) => {
    const { number } = workItemParamsSchema.parse(request.params);
    const body = addEntrySchema.parse(request.body);

    const entry = await entryService.addEntry(
      app.db,
      request.membership!,
      request.user!.id,
      number,
      body,
    );

    return reply.code(201).send({ entry });
  });

  app.patch("/:entryId", async (request) => {
    const { number, entryId } = entryParamsSchema.parse(request.params);
    const patch = updateEntrySchema.parse(request.body);

    const entry = await entryService.updateEntry(
      app.db,
      request.membership!,
      request.user!.id,
      number,
      entryId,
      patch,
    );

    return { entry };
  });
}
