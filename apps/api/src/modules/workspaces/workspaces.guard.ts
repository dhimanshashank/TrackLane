import type { FastifyRequest } from "fastify";
import { notFound } from "../../lib/errors";
import { workspaceParamsSchema } from "./workspaces.schemas";
import * as workspaceRepo from "./workspaces.repository";

declare module "fastify" {
  interface FastifyRequest {
    membership: workspaceRepo.Membership | null;
  }
}

export async function requireMembership(request: FastifyRequest) {
  const { workspaceId } = workspaceParamsSchema.parse(request.params);

  const membership = await workspaceRepo.findMembership(
    request.server.db,
    workspaceId,
    request.user!.id,
  );

  if (!membership) throw notFound("Workspace not found", "WORKSPACE_NOT_FOUND");

  request.membership = membership;
}
