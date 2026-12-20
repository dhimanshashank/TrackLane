import type { Insertable, Selectable, UpdateObject } from "kysely";
import { sql, type Database, type DB } from "@tracklane/db";

export const ENTRY_COLUMNS = [
  "id",
  "kind",
  "body",
  "author_type",
  "author_user_id",
  "edited_at",
  "created_at",
] as const;

export type Entry = Pick<Selectable<DB["log_entries"]>, (typeof ENTRY_COLUMNS)[number]>;

export async function insertEntry(
  trx: Database,
  values: Insertable<DB["log_entries"]>,
): Promise<Entry> {
  return trx
    .insertInto("log_entries")
    .values(values)
    .returning(ENTRY_COLUMNS)
    .executeTakeFirstOrThrow();
}

// Scoped by work item, so an entry id from another item is not found.
export async function findEntry(
  trx: Database,
  itemId: string,
  entryId: string,
): Promise<(Entry & { iteration_id: string }) | undefined> {
  return trx
    .selectFrom("log_entries")
    .select(ENTRY_COLUMNS)
    .select("iteration_id")
    .where("id", "=", entryId)
    .where("work_item_id", "=", itemId)
    .executeTakeFirst();
}

export async function updateEntry(
  trx: Database,
  entryId: string,
  changes: UpdateObject<DB, "log_entries">,
): Promise<Entry> {
  return trx
    .updateTable("log_entries")
    .set({ ...changes, edited_at: sql<Date>`greatest(created_at, now())` })
    .where("id", "=", entryId)
    .returning(ENTRY_COLUMNS)
    .executeTakeFirstOrThrow();
}
