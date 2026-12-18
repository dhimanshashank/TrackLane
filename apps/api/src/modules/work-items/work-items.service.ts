import type { Database } from "@tracklane/db";
import { notFound } from "../../lib/errors";
import type { Membership } from "../workspaces/workspaces.repository";
import * as itemRepo from "./work-items.repository";
import * as eventRepo from "../events/events.repository";
import type { CreateWorkItemBody } from "./work-items.schemas";

const toKey = (prefix: string, number: number) => `${prefix}-${number}`;

// One transaction (U16, D11): number + item + iteration 01 + event, all or nothing.
// Everything inside uses trx; a db call here would run outside the transaction.
export async function createWorkItem(
  db: Database,
  workspace: Membership,
  userId: string,
  input: CreateWorkItemBody,
) {
  return db.transaction().execute(async (trx) => {
    const number = await itemRepo.allocateItemNumber(trx, workspace.id);

    const item = await itemRepo.insertWorkItem(trx, {
      workspace_id: workspace.id,
      number,
      title: input.title,
      description: input.description ?? null,
      created_by: userId,
    });

    const iteration = await itemRepo.insertIteration(trx, {
      workspace_id: workspace.id,
      work_item_id: item.id,
      position: 1,
      type: input.iteration_type,
    });

    await eventRepo.insertEvent(trx, {
      workspace_id: workspace.id,
      work_item_id: item.id,
      iteration_id: iteration.id,
      actor_type: "user",
      actor_user_id: userId,
      action: "work_item.created",
      payload: JSON.stringify({
        after: { number, title: item.title, iteration_type: iteration.type },
      }),
    });

    return { ...item, key: toKey(workspace.key_prefix, number), iteration };
  });
}

export async function getWorkItem(db: Database, workspace: Membership, number: number) {
  const item = await itemRepo.findWorkItemByNumber(db, workspace.id, number);
  if (!item) throw notFound("Work item not found", "WORK_ITEM_NOT_FOUND");

  return { ...item, key: toKey(workspace.key_prefix, item.number) };
}
