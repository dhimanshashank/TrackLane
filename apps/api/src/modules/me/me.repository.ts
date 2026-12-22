import { sql, type Database } from "@tracklane/db";

// "What you wrote" is every entry the user wrote by hand. Entries of a coding agent are not
// counted, even when the agent works under this user's token.
function ownEntries(db: Database, userId: string) {
  return db
    .selectFrom("log_entries")
    .innerJoin("workspace_members", (join) =>
      join
        .onRef("workspace_members.workspace_id", "=", "log_entries.workspace_id")
        .on("workspace_members.user_id", "=", userId),
    )
    .where("log_entries.author_user_id", "=", userId)
    .where("log_entries.author_type", "=", "user");
}

export async function countOwnEntries(db: Database, userId: string) {
  return ownEntries(db, userId)
    .select((eb) => [
      "log_entries.kind",
      eb.cast<number>(eb.fn.countAll(), "integer").as("count"),
      eb.fn.min("log_entries.created_at").as("first_at"),
    ])
    .groupBy("log_entries.kind")
    .execute();
}

export async function recentOwnEntries(db: Database, userId: string, limit: number) {
  return ownEntries(db, userId)
    .innerJoin("work_items", "work_items.id", "log_entries.work_item_id")
    .innerJoin("workspaces", "workspaces.id", "log_entries.workspace_id")
    .innerJoin("iterations", "iterations.id", "log_entries.iteration_id")
    .select([
      "log_entries.id",
      "log_entries.kind",
      "log_entries.created_at",
      sql<string>`left(log_entries.body, 200)`.as("excerpt"),
      "workspaces.id as workspace_id",
      "workspaces.key_prefix",
      "work_items.number",
      "work_items.title",
      "iterations.position as round",
    ])
    .orderBy("log_entries.created_at", "desc")
    .orderBy("log_entries.id", "desc")
    .limit(limit)
    .execute();
}

// Items that are not done, where the user last wrote in a round that is still open.
export async function openItemsWrittenIn(db: Database, userId: string, limit: number) {
  return ownEntries(db, userId)
    .innerJoin("iterations", "iterations.id", "log_entries.iteration_id")
    .innerJoin("work_items", "work_items.id", "log_entries.work_item_id")
    .innerJoin("workspaces", "workspaces.id", "log_entries.workspace_id")
    .where("iterations.closed_at", "is", null)
    .where("work_items.status", "!=", "done")
    .select([
      "work_items.id",
      "work_items.number",
      "work_items.title",
      "work_items.status",
      "workspaces.id as workspace_id",
      "workspaces.key_prefix",
    ])
    .select((eb) => eb.fn.max("log_entries.created_at").as("wrote_at"))
    .groupBy([
      "work_items.id",
      "work_items.number",
      "work_items.title",
      "work_items.status",
      "workspaces.id",
      "workspaces.key_prefix",
    ])
    .orderBy("wrote_at", "desc")
    .orderBy("work_items.id", "desc")
    .limit(limit)
    .execute();
}
