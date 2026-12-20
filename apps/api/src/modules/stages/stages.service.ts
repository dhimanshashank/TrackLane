import { sql, type Database } from "@tracklane/db";
import { diffFields } from "../../lib/diff";
import { conflict, notFound } from "../../lib/errors";
import * as eventRepo from "../events/events.repository";
import { lockItem } from "../work-items/lock-item";
import * as itemRepo from "../work-items/work-items.repository";
import type { Membership } from "../workspaces/workspaces.repository";
import * as stageRepo from "./stages.repository";
import type { AddStageBody, UpdateStageBody } from "./stages.schemas";

export async function addStage(
  db: Database,
  workspace: Membership,
  userId: string,
  number: number,
  input: AddStageBody,
) {
  return db.transaction().execute(async (trx) => {
    const item = await lockItem(trx, workspace.id, number);

    const iteration = await itemRepo.findOpenIteration(trx, item.id);
    if (!iteration) throw conflict("This item has no open iteration", "NO_OPEN_ITERATION");

    const position = await stageRepo.nextStagePosition(trx, iteration.id);
    const [stage] = await stageRepo.insertStages(trx, [
      {
        workspace_id: workspace.id,
        work_item_id: item.id,
        iteration_id: iteration.id,
        position,
        name: input.name,
      },
    ]);
    if (!stage) throw new Error("Stage insert returned no row");

    await eventRepo.insertEvent(trx, {
      workspace_id: workspace.id,
      work_item_id: item.id,
      iteration_id: iteration.id,
      actor_type: "user",
      actor_user_id: userId,
      action: "stage.added",
      payload: JSON.stringify({ stage_id: stage.id, after: { position, name: stage.name } }),
    });

    return stage;
  });
}

export async function updateStage(
  db: Database,
  workspace: Membership,
  userId: string,
  number: number,
  stageId: string,
  patch: UpdateStageBody,
) {
  return db.transaction().execute(async (trx) => {
    const item = await lockItem(trx, workspace.id, number);
    return applyStagePatch(
      trx,
      { workspaceId: workspace.id, itemId: item.id, userId },
      stageId,
      patch,
    );
  });
}

// The caller must hold the work item's row lock.
export async function applyStagePatch(
  trx: Database,
  ctx: { workspaceId: string; itemId: string; userId: string },
  stageId: string,
  patch: UpdateStageBody,
) {
  const found = await stageRepo.findStage(trx, ctx.itemId, stageId);
  if (!found) throw notFound("Stage not found", "STAGE_NOT_FOUND");
  const { iteration_id, iteration_closed_at, ...current } = found;

  // A closed iteration is a record of what happened, so its stages can't change (D8).
  if (iteration_closed_at) throw conflict("This iteration is closed", "ITERATION_CLOSED");

  const diff = diffFields(current, patch, ["name", "status"]);
  if (!diff) return current;
  const { before, after } = diff;

  const completedAt =
    after.status === undefined
      ? {}
      : { completed_at: after.status === "done" ? sql<Date>`now()` : null };

  const stage = await stageRepo.updateStage(trx, stageId, { ...after, ...completedAt });

  await eventRepo.insertEvent(trx, {
    workspace_id: ctx.workspaceId,
    work_item_id: ctx.itemId,
    iteration_id,
    actor_type: "user",
    actor_user_id: ctx.userId,
    action: "stage.updated",
    payload: JSON.stringify({ stage_id: stageId, before, after }),
  });

  return stage;
}
