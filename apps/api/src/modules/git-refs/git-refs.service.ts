import type { Database } from "@tracklane/db";
import { diffFields } from "../../lib/diff";
import { conflict, notFound } from "../../lib/errors";
import * as eventRepo from "../events/events.repository";
import { lockItem } from "../work-items/lock-item";
import * as itemRepo from "../work-items/work-items.repository";
import type { Membership } from "../workspaces/workspaces.repository";
import * as gitRefRepo from "./git-refs.repository";
import type { AddGitRefBody, UpdateGitRefBody } from "./git-refs.schemas";

export async function addGitRef(
  db: Database,
  workspace: Membership,
  userId: string,
  number: number,
  input: AddGitRefBody,
) {
  return db.transaction().execute(async (trx) => {
    const item = await lockItem(trx, workspace.id, number);

    const iteration = await itemRepo.findOpenIteration(trx, item.id);
    if (!iteration) throw conflict("This item has no open iteration", "NO_OPEN_ITERATION");

    const parent = {
      workspace_id: workspace.id,
      work_item_id: item.id,
      iteration_id: iteration.id,
    };
    // The same ref twice in one iteration hits a UNIQUE rule: 409 ALREADY_EXISTS.
    const gitRef = await gitRefRepo.insertGitRef(trx, { ...parent, ...input });

    await eventRepo.insertEvent(trx, {
      ...parent,
      actor_type: "user",
      actor_user_id: userId,
      action: "git_ref.added",
      payload: JSON.stringify({
        git_ref_id: gitRef.id,
        after: { kind: gitRef.kind, repo: gitRef.repo, ref: gitRef.ref },
      }),
    });

    return gitRef;
  });
}

export async function updateGitRef(
  db: Database,
  workspace: Membership,
  userId: string,
  number: number,
  refId: string,
  patch: UpdateGitRefBody,
) {
  return db.transaction().execute(async (trx) => {
    const item = await lockItem(trx, workspace.id, number);

    const found = await gitRefRepo.findGitRef(trx, item.id, refId);
    if (!found) throw notFound("Git ref not found", "GIT_REF_NOT_FOUND");
    const { iteration_id, ...current } = found;

    if (current.kind !== "merge_request") {
      throw conflict("Only a merge request has a state", "NOT_A_MERGE_REQUEST");
    }

    // Allowed in a closed iteration: a merge request often merges after the round ends.
    const diff = diffFields(current, patch, ["mr_state"]);
    if (!diff) return current;

    const gitRef = await gitRefRepo.updateGitRef(trx, refId, diff.after);

    await eventRepo.insertEvent(trx, {
      workspace_id: workspace.id,
      work_item_id: item.id,
      iteration_id,
      actor_type: "user",
      actor_user_id: userId,
      action: "git_ref.updated",
      payload: JSON.stringify({ git_ref_id: refId, before: diff.before, after: diff.after }),
    });

    return gitRef;
  });
}
