import { sql, type Database } from "@tracklane/db";

// Each query reads one kind of data for a whole page of items. So a page costs the same number of
// queries for 1 row or 100 rows (no N+1). Callers must not pass an empty list: `in ()` is invalid.

// DISTINCT ON keeps the first row of each group, here the highest position of each item.
export async function latestIterations(db: Database, itemIds: string[]) {
  return db
    .selectFrom("iterations")
    .distinctOn("work_item_id")
    .select(["id", "work_item_id", "position", "type", "closed_at"])
    .where("work_item_id", "in", itemIds)
    .orderBy("work_item_id")
    .orderBy("position", "desc")
    .execute();
}

export async function stagesOfIterations(db: Database, iterationIds: string[]) {
  return db
    .selectFrom("stages")
    .select(["id", "iteration_id", "position", "name", "status"])
    .where("iteration_id", "in", iterationIds)
    .orderBy("position")
    .execute();
}

export async function newestBranches(db: Database, iterationIds: string[]) {
  return db
    .selectFrom("git_refs")
    .distinctOn("iteration_id")
    .select(["iteration_id", "repo", "ref", "url"])
    .where("iteration_id", "in", iterationIds)
    .where("kind", "=", "branch")
    .orderBy("iteration_id")
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .execute();
}

// Only the start of the text: a body can be 20,000 characters and a row shows one line.
export async function newestEntries(db: Database, itemIds: string[]) {
  return db
    .selectFrom("log_entries")
    .distinctOn("work_item_id")
    .select([
      "work_item_id",
      "id",
      "kind",
      "created_at",
      sql<string>`left(body, 200)`.as("excerpt"),
    ])
    .where("work_item_id", "in", itemIds)
    .orderBy("work_item_id")
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .execute();
}
