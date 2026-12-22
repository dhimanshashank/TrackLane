import type { Insertable, Selectable, UpdateObject } from "kysely";
import { sql, type Database, type DB } from "@tracklane/db";
import type { Cursor } from "../../lib/cursor";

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

export type WorkItem = Pick<Selectable<DB["work_items"]>, (typeof WORK_ITEM_COLUMNS)[number]>;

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

// Same lookup as findWorkItemByNumber, but the row stays locked until the transaction ends.
export async function lockWorkItemByNumber(
  trx: Database,
  workspaceId: string,
  number: number,
): Promise<WorkItem | undefined> {
  return trx
    .selectFrom("work_items")
    .select(WORK_ITEM_COLUMNS)
    .where("workspace_id", "=", workspaceId)
    .where("number", "=", number)
    .forUpdate()
    .executeTakeFirst();
}

export async function updateWorkItem(
  trx: Database,
  itemId: string,
  changes: UpdateObject<DB, "work_items">,
): Promise<WorkItem> {
  return trx
    .updateTable("work_items")
    .set({ ...changes, updated_at: sql<Date>`now()` })
    .where("id", "=", itemId)
    .returning(WORK_ITEM_COLUMNS)
    .executeTakeFirstOrThrow();
}

// Returns undefined when the item has no open iteration.
export async function closeOpenIteration(
  trx: Database,
  itemId: string,
): Promise<{ id: string } | undefined> {
  return trx
    .updateTable("iterations")
    .set({ closed_at: sql<Date>`greatest(started_at, now())` })
    .where("work_item_id", "=", itemId)
    .where("closed_at", "is", null)
    .returning("id")
    .executeTakeFirst();
}

export async function findOpenIteration(
  trx: Database,
  itemId: string,
): Promise<{ id: string } | undefined> {
  return trx
    .selectFrom("iterations")
    .select("id")
    .where("work_item_id", "=", itemId)
    .where("closed_at", "is", null)
    .executeTakeFirst();
}

// Moves the item to the top of the list. Not updateWorkItem: a log entry doesn't edit the item.
export async function touchLastEntry(trx: Database, itemId: string): Promise<void> {
  // greatest(): now() is when this transaction started, which can be before a newer entry
  // that committed while we waited for the lock.
  await trx
    .updateTable("work_items")
    .set({ last_entry_at: sql<Date>`greatest(last_entry_at, now())` })
    .where("id", "=", itemId)
    .execute();
}

// last_entry_at as UTC text with microseconds, in the format lib/cursor.ts expects.
const CURSOR_TS = sql<string>`to_char(last_entry_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

export interface ListWorkItemsOptions {
  status: string | undefined;
  type: string | undefined;
  cursor: Cursor | undefined;
  limit: number;
}

// Newest activity first; id breaks ties so the order is total.
export async function listWorkItems(
  db: Database,
  workspaceId: string,
  options: ListWorkItemsOptions,
): Promise<(WorkItem & { cursor_ts: string })[]> {
  const { status, type, cursor, limit } = options;

  let query = db
    .selectFrom("work_items")
    .select(WORK_ITEM_COLUMNS)
    .select(CURSOR_TS.as("cursor_ts"))
    .where("workspace_id", "=", workspaceId);

  if (status === "active") query = query.where("status", "in", ["in_progress", "blocked"]);
  else if (status) query = query.where("status", "=", status);

  if (type) {
    query = query.where((eb) =>
      eb(
        eb
          .selectFrom("iterations")
          .select("iterations.type")
          .whereRef("iterations.work_item_id", "=", "work_items.id")
          .orderBy("iterations.position", "desc")
          .limit(1),
        "=",
        type,
      ),
    );
  }

  if (cursor) {
    query = query.where((eb) =>
      eb(
        eb.refTuple("last_entry_at", "id"),
        "<",
        eb.tuple(sql<Date>`${cursor.ts}::timestamptz`, cursor.id),
      ),
    );
  }

  return query.orderBy("last_entry_at", "desc").orderBy("id", "desc").limit(limit).execute();
}

export async function countByStatus(db: Database, workspaceId: string) {
  return db
    .selectFrom("work_items")
    .select((eb) => ["status", eb.cast<number>(eb.fn.countAll(), "integer").as("count")])
    .where("workspace_id", "=", workspaceId)
    .groupBy("status")
    .execute();
}
