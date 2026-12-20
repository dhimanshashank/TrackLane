import type { FastifyInstance } from "fastify";
import { workItemParamsSchema } from "../work-items/work-items.schemas";
import { streamParamsSchema, streamQuerySchema } from "./record.schemas";
import * as recordService from "./record.service";

export async function recordRoutes(app: FastifyInstance) {
  app.get("/record", async (request) => {
    const { number } = workItemParamsSchema.parse(request.params);

    return recordService.getRecord(app.db, request.membership!, number);
  });

  app.get("/iterations/:position/stream", async (request) => {
    const { number, position } = streamParamsSchema.parse(request.params);
    const query = streamQuerySchema.parse(request.query);

    return recordService.getStream(app.db, request.membership!, number, position, query);
  });
}
