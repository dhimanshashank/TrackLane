import { sql, type Database } from "@tracklane/db";
import { decodeCursor, encodeCursor } from "../../lib/cursor";
import { diffFields } from "../../lib/diff";
import { notFound } from "../../lib/errors";
import { toKey } from "../../lib/item-key";
import type { Membership } from "../workspaces/workspaces.repository";
import { addRowDetails } from "./list-rows";
import * as itemRepo from "./work-items.repository";
import * as eventRepo from "../events/events.repository";
import * as gitRefRepo from "../git-refs/git-refs.repository";
import * as stageRepo from "../stages/stages.repository";
import type {
  CreateWorkItemBody,
  ListWorkItemsQuery,
  UpdateWorkItemBody,
} from "./work-items.schemas";

// One transaction (U16, D11): number + item + iteration 01 + branch + stages + event, all or nothing.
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
      // A typed link, entered by hand until the v0.3 import (D2). Both set or both null (D15).
      external_source: input.clickup_task_id ? "clickup" : null,
      external_id: input.clickup_task_id ?? null,
      created_by: userId,
    });

    const iteration = await itemRepo.insertIteration(trx, {
      workspace_id: workspace.id,
      work_item_id: item.id,
      position: 1,
      type: input.iteration_type,
    });

    // Every child row carries the same three keys (D19).
    const parent = {
      workspace_id: workspace.id,
      work_item_id: item.id,
      iteration_id: iteration.id,
    };

    const gitRefs = input.branch
      ? [await gitRefRepo.insertGitRef(trx, { ...parent, kind: "branch", ...input.branch })]
      : [];

    // An INSERT with zero rows is invalid SQL, so skip it. RETURNING promises no order, so sort.
    const stages =
      input.stages.length === 0
        ? []
        : await stageRepo.insertStages(
            trx,
            input.stages.map((name, index) => ({ ...parent, position: index + 1, name })),
          );
    stages.sort((a, b) => a.position - b.position);

    await eventRepo.insertEvent(trx, {
      ...parent,
      actor_type: "user",
      actor_user_id: userId,
      action: "work_item.created",
      payload: JSON.stringify({
        after: {
          number,
          title: item.title,
          iteration_type: iteration.type,
          branch: input.branch ?? null,
          stages: input.stages,
          clickup_task_id: input.clickup_task_id,
        },
      }),
    });

    return {
      ...item,
      key: toKey(workspace.key_prefix, number),
      iteration: { ...iteration, git_refs: gitRefs, stages },
    };
  });
}

export async function getWorkItem(db: Database, workspace: Membership, number: number) {
  const item = await itemRepo.findWorkItemByNumber(db, workspace.id, number);
  if (!item) throw notFound("Work item not found", "WORK_ITEM_NOT_FOUND");

  return { ...item, key: toKey(workspace.key_prefix, item.number) };
}

const EDITABLE_FIELDS = ["title", "description", "status"] as const;

export async function updateWorkItem(
  db: Database,
  workspace: Membership,
  userId: string,
  number: number,
  patch: UpdateWorkItemBody,
) {
  return db.transaction().execute(async (trx) => {
    // Locked first: a second PATCH waits here, so its `before` values are never stale.
    const current = await itemRepo.lockWorkItemByNumber(trx, workspace.id, number);
    if (!current) throw notFound("Work item not found", "WORK_ITEM_NOT_FOUND");

    const key = toKey(workspace.key_prefix, number);
    const diff = diffFields(current, patch, EDITABLE_FIELDS);
    if (!diff) return { ...current, key };
    const { before, after } = diff;

    // completed_at follows status (D7). sql now() is the database clock, like every other timestamp.
    const completedAt =
      after.status === undefined
        ? {}
        : { completed_at: after.status === "done" ? sql<Date>`now()` : null };

    const item = await itemRepo.updateWorkItem(trx, current.id, { ...after, ...completedAt });

    // Done closes the open iteration (D11). Leaving done doesn't reopen it (D10).
    const closedIteration =
      after.status === "done" ? await itemRepo.closeOpenIteration(trx, current.id) : undefined;

    await eventRepo.insertEvent(trx, {
      workspace_id: workspace.id,
      work_item_id: current.id,
      iteration_id: closedIteration?.id ?? null,
      actor_type: "user",
      actor_user_id: userId,
      action: "work_item.updated",
      payload: JSON.stringify({ before, after }),
    });

    return { ...item, key };
  });
}

export async function listWorkItems(
  db: Database,
  workspace: Membership,
  query: ListWorkItemsQuery,
) {
  const rows = await itemRepo.listWorkItems(db, workspace.id, {
    status: query.status,
    type: query.type,
    cursor: query.cursor === undefined ? undefined : decodeCursor(query.cursor),
    limit: query.limit + 1, // one extra row tells us whether there is a next page
  });

  const page = rows.slice(0, query.limit);
  const last = page.at(-1);

  const items = page.map(({ cursor_ts, ...item }) => ({
    ...item,
    key: toKey(workspace.key_prefix, item.number),
  }));

  return {
    items: await addRowDetails(db, items),
    next_cursor:
      last && rows.length > query.limit ? encodeCursor({ ts: last.cursor_ts, id: last.id }) : null,
  };
}

// The sidebar counts (U14). A status with no items has no row, so start from zero.
export async function countWorkItems(db: Database, workspace: Membership) {
  const counts = { in_progress: 0, blocked: 0, done: 0 };
  for (const row of await itemRepo.countByStatus(db, workspace.id)) {
    counts[row.status as keyof typeof counts] = row.count;
  }
  return { counts };
}
