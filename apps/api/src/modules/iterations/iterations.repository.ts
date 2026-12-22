import { sql, type Database } from "@tracklane/db";
import { GIT_REF_COLUMNS } from "../git-refs/git-refs.repository";
import { STAGE_COLUMNS } from "../stages/stages.repository";

export async function findLatestIteration(trx: Database, itemId: string) {
  return trx
    .selectFrom("iterations")
    .select(["id", "position"])
    .where("work_item_id", "=", itemId)
    .orderBy("position", "desc")
    .limit(1)
    .executeTakeFirstOrThrow();
}

// Copies, not moves: the closed iteration stays a record of what was unfinished (D8).
// INSERT ... SELECT keeps the rows in the database, and copying zero rows is valid.
export async function copyUnfinishedStages(trx: Database, fromId: string, toId: string) {
  return trx
    .insertInto("stages")
    .columns([
      "workspace_id",
      "work_item_id",
      "iteration_id",
      "position",
      "name",
      "status",
      "carried_from_stage_id",
    ])
    .expression((eb) =>
      eb
        .selectFrom("stages")
        .select([
          "workspace_id",
          "work_item_id",
          sql<string>`${toId}::uuid`.as("iteration_id"),
          sql<number>`row_number() over (order by position)`.as("position"),
          "name",
          "status",
          "id as carried_from_stage_id",
        ])
        .where("iteration_id", "=", fromId)
        .where("status", "!=", "done"),
    )
    .returning(STAGE_COLUMNS)
    .execute();
}

export async function copyBranches(trx: Database, fromId: string, toId: string) {
  return trx
    .insertInto("git_refs")
    .columns([
      "workspace_id",
      "work_item_id",
      "iteration_id",
      "kind",
      "repo",
      "ref",
      "title",
      "url",
    ])
    .expression((eb) =>
      eb
        .selectFrom("git_refs")
        .select([
          "workspace_id",
          "work_item_id",
          sql<string>`${toId}::uuid`.as("iteration_id"),
          "kind",
          "repo",
          "ref",
          "title",
          "url",
        ])
        .where("iteration_id", "=", fromId)
        .where("kind", "=", "branch"),
    )
    .returning(GIT_REF_COLUMNS)
    .execute();
}

export async function findIterationByPosition(trx: Database, itemId: string, position: number) {
  return trx
    .selectFrom("iterations")
    .select(["id", "position", "type", "summary", "started_at", "closed_at"])
    .where("work_item_id", "=", itemId)
    .where("position", "=", position)
    .executeTakeFirst();
}

export async function updateSummary(trx: Database, iterationId: string, summary: string | null) {
  return trx
    .updateTable("iterations")
    .set({ summary })
    .where("id", "=", iterationId)
    .returning(["id", "position", "type", "summary", "started_at", "closed_at"])
    .executeTakeFirstOrThrow();
}
