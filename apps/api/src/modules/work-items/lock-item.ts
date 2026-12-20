import type { Database } from "@tracklane/db";
import { notFound } from "../../lib/errors";
import * as itemRepo from "./work-items.repository";

// Every write inside an item locks the item row first. So two writes can't take the same
// position, and nobody can close the iteration halfway through.
export async function lockItem(trx: Database, workspaceId: string, number: number) {
  const item = await itemRepo.lockWorkItemByNumber(trx, workspaceId, number);
  if (!item) throw notFound("Work item not found", "WORK_ITEM_NOT_FOUND");
  return item;
}
