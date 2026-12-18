import type { Insertable } from "kysely";
import type { Database, DB } from "@tracklane/db";

export const WORK_ITEM_COLUMNS = [
  "id",
  "number",
  "title",
  "description",
  "status",
  "completed_at",
  "last_entry_at",
  "created_at",
  "updated_at",
] as const;

const ITERATION_COLUMNS = ["id", "position", "type", "started_at", "closed_at"] as const;

// One UPDATE reads and increments the counter. Its row lock makes concurrent creates in the
// same workspace wait for each other, so no two items get the same number.
export async function allocateItemNumber(trx: Database, workspaceId: string) {
  const row = await trx
    .updateTable("workspaces")
    .set((eb) => ({ next_item_number: eb("next_item_number", "+", 1) }))
    .where("id", "=", workspaceId)
    .returning((eb) => eb("next_item_number", "-", 1).as("number"))
    .executeTakeFirstOrThrow();

  return row.number;
}

export async function insertWorkItem(trx: Database, values: Insertable<DB["work_items"]>) {
  return trx
    .insertInto("work_items")
    .values(values)
    .returning(WORK_ITEM_COLUMNS)
    .executeTakeFirstOrThrow();
}

export async function insertIteration(trx: Database, values: Insertable<DB["iterations"]>) {
  return trx
    .insertInto("iterations")
    .values(values)
    .returning(ITERATION_COLUMNS)
    .executeTakeFirstOrThrow();
}

// Scoped by workspace: item numbers are only unique inside one workspace.
export async function findWorkItemByNumber(db: Database, workspaceId: string, number: number) {
  return db
    .selectFrom("work_items")
    .select(WORK_ITEM_COLUMNS)
    .where("workspace_id", "=", workspaceId)
    .where("number", "=", number)
    .executeTakeFirst();
}
