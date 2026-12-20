import type { Database } from "@tracklane/db";
import { diffFields } from "../../lib/diff";
import { conflict, forbidden, notFound } from "../../lib/errors";
import * as eventRepo from "../events/events.repository";
import { applyStagePatch } from "../stages/stages.service";
import { lockItem } from "../work-items/lock-item";
import * as itemRepo from "../work-items/work-items.repository";
import type { Membership } from "../workspaces/workspaces.repository";
import * as entryRepo from "./entries.repository";
import type { AddEntryBody, UpdateEntryBody } from "./entries.schemas";

interface EntryParent {
  workspace_id: string;
  work_item_id: string;
  iteration_id: string;
}

// Everything a new entry needs: the row, the item's last activity, and the event.
// The caller must hold the work item's row lock.
export async function createEntry(
  trx: Database,
  parent: EntryParent,
  userId: string,
  values: { kind: string; body: string },
) {
  // The server names the author; a client can't write as someone else (D18).
  const entry = await entryRepo.insertEntry(trx, {
    ...parent,
    ...values,
    author_type: "user",
    author_user_id: userId,
  });
  await itemRepo.touchLastEntry(trx, parent.work_item_id);

  // No body here: log_entries already holds the text.
  await eventRepo.insertEvent(trx, {
    ...parent,
    actor_type: "user",
    actor_user_id: userId,
    action: "entry.added",
    payload: JSON.stringify({ entry_id: entry.id, after: { kind: entry.kind } }),
  });

  return entry;
}

export async function addEntry(
  db: Database,
  workspace: Membership,
  userId: string,
  number: number,
  input: AddEntryBody,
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
    const entry = await createEntry(trx, parent, userId, { kind: input.kind, body: input.body });

    // Same transaction: a wrong stage id also removes the entry (U27).
    if (input.blocked_stage_id) {
      const ctx = { workspaceId: workspace.id, itemId: item.id, userId };
      await applyStagePatch(trx, ctx, input.blocked_stage_id, { status: "blocked" });
    }

    return entry;
  });
}

export async function updateEntry(
  db: Database,
  workspace: Membership,
  userId: string,
  number: number,
  entryId: string,
  patch: UpdateEntryBody,
) {
  return db.transaction().execute(async (trx) => {
    const item = await lockItem(trx, workspace.id, number);

    const found = await entryRepo.findEntry(trx, item.id, entryId);
    if (!found) throw notFound("Entry not found", "ENTRY_NOT_FOUND");
    const { iteration_id, ...current } = found;

    if (current.author_user_id !== userId) {
      throw forbidden("Only the author can edit an entry", "NOT_ENTRY_AUTHOR");
    }

    // Allowed in a closed iteration: the event keeps the old text (D13).
    const diff = diffFields(current, patch, ["kind", "body"]);
    if (!diff) return current;

    const entry = await entryRepo.updateEntry(trx, entryId, diff.after);

    await eventRepo.insertEvent(trx, {
      workspace_id: workspace.id,
      work_item_id: item.id,
      iteration_id,
      actor_type: "user",
      actor_user_id: userId,
      action: "entry.updated",
      payload: JSON.stringify({ entry_id: entryId, before: diff.before, after: diff.after }),
    });

    return entry;
  });
}
