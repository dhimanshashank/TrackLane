import type { Database } from "@tracklane/db";
import { diffFields } from "../../lib/diff";
import { conflict, forbidden } from "../../lib/errors";
import * as eventRepo from "../events/events.repository";
import * as workspaceRepo from "./workspaces.repository";
import type { Membership } from "./workspaces.repository";
import type { CreateWorkspaceBody, UpdateWorkspaceBody } from "./workspaces.schemas";

// Name and item prefix (U5). Item keys are built when read, so a new prefix renames every key.
export async function updateWorkspace(
  db: Database,
  workspace: Membership,
  userId: string,
  patch: UpdateWorkspaceBody,
) {
  // The guard already proved membership (404). This is about what a member may do (403).
  if (workspace.role !== "owner") {
    throw forbidden("Only the owner can change the workspace", "NOT_WORKSPACE_OWNER");
  }

  return db.transaction().execute(async (trx) => {
    const current = await workspaceRepo.lockWorkspace(trx, workspace.id);

    const diff = diffFields(current, patch, ["name", "key_prefix"]);
    if (!diff) return { ...workspace, ...current };

    const updated = await workspaceRepo.updateWorkspace(trx, workspace.id, diff.after);

    await eventRepo.insertEvent(trx, {
      workspace_id: workspace.id,
      actor_type: "user",
      actor_user_id: userId,
      action: "workspace.updated",
      payload: JSON.stringify({ before: diff.before, after: diff.after }),
    });

    return { ...workspace, ...updated };
  });
}

// A person who owns this many workspaces is not using the product as meant. The cap also
// stops one account from filling the database.
export const MAX_OWNED_WORKSPACES = 10;

export async function createWorkspace(db: Database, userId: string, input: CreateWorkspaceBody) {
  return db.transaction().execute(async (trx) => {
    // Locks the user's row, so two requests at once cannot both pass the cap.
    await trx.selectFrom("users").select("id").where("id", "=", userId).forUpdate().execute();

    if ((await workspaceRepo.countOwnedWorkspaces(trx, userId)) >= MAX_OWNED_WORKSPACES) {
      throw conflict(
        `You can own up to ${MAX_OWNED_WORKSPACES} workspaces`,
        "WORKSPACE_LIMIT_REACHED",
      );
    }

    const workspace = await workspaceRepo.insertWorkspace(trx, {
      name: input.name,
      key_prefix: input.key_prefix,
      created_by: userId,
    });
    await workspaceRepo.insertMember(trx, {
      workspace_id: workspace.id,
      user_id: userId,
      role: "owner",
    });
    await eventRepo.insertEvent(trx, {
      workspace_id: workspace.id,
      actor_type: "user",
      actor_user_id: userId,
      action: "workspace.created",
      payload: JSON.stringify({ after: { name: input.name, key_prefix: input.key_prefix } }),
    });

    return { ...workspace, role: "owner" as const };
  });
}
