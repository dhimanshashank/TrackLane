import type { Kysely } from "kysely";

// The list screen reads the newest entry of each item, and the record counts an item's entries.
// The existing stream index starts with iteration_id, so it can't serve either one.
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createIndex("log_entries_work_item_idx")
    .on("log_entries")
    .columns(["work_item_id", "created_at desc"])
    .execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropIndex("log_entries_work_item_idx").execute();
}
