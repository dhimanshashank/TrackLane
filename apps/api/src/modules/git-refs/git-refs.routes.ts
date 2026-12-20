import type { FastifyInstance } from "fastify";
import { workItemParamsSchema } from "../work-items/work-items.schemas";
import { addGitRefSchema, gitRefParamsSchema, updateGitRefSchema } from "./git-refs.schemas";
import * as gitRefService from "./git-refs.service";

export async function gitRefsRoutes(app: FastifyInstance) {
  app.post("/", async (request, reply) => {
    const { number } = workItemParamsSchema.parse(request.params);
    const body = addGitRefSchema.parse(request.body);

    const gitRef = await gitRefService.addGitRef(
      app.db,
      request.membership!,
      request.user!.id,
      number,
      body,
    );

    return reply.code(201).send({ git_ref: gitRef });
  });

  app.patch("/:refId", async (request) => {
    const { number, refId } = gitRefParamsSchema.parse(request.params);
    const patch = updateGitRefSchema.parse(request.body);

    const gitRef = await gitRefService.updateGitRef(
      app.db,
      request.membership!,
      request.user!.id,
      number,
      refId,
      patch,
    );

    return { git_ref: gitRef };
  });
}
