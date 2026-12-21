import type { Database } from "@tracklane/db";
import { diffFields } from "../../lib/diff";
import { forbidden } from "../../lib/errors";
import * as eventRepo from "../events/events.repository";
import * as workspaceRepo from "./workspaces.repository";
import type { Membership } from "./workspaces.repository";
import type { UpdateWorkspaceBody } from "./workspaces.schemas";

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
