import { sql, type Database } from "@tracklane/db";
import { GIT_REF_COLUMNS } from "../git-refs/git-refs.repository";
import { STAGE_COLUMNS } from "../stages/stages.repository";
import { WORK_ITEM_COLUMNS } from "../work-items/work-items.repository";
import type { StreamQuery } from "./record.schemas";

export async function findRecordItem(db: Database, workspaceId: string, number: number) {
  return db
    .selectFrom("work_items")
    .select(WORK_ITEM_COLUMNS)
    .select(["external_source", "external_id"])
    .where("workspace_id", "=", workspaceId)
    .where("number", "=", number)
    .executeTakeFirst();
}

// Each list below reads all rows of the item at once. The service groups them by iteration, so
// there is no query per iteration (the N+1 problem).
export async function listIterations(db: Database, itemId: string) {
  return db
    .selectFrom("iterations")
    .select(["id", "position", "type", "summary", "started_at", "closed_at"])
    .where("work_item_id", "=", itemId)
    .orderBy("position")
    .execute();
}

export async function listStages(db: Database, itemId: string) {
  return db
    .selectFrom("stages")
    .select(STAGE_COLUMNS)
    .select("iteration_id")
    .where("work_item_id", "=", itemId)
    .orderBy("position")
    .execute();
}

export async function listGitRefs(db: Database, itemId: string) {
  return db
    .selectFrom("git_refs")
    .select(GIT_REF_COLUMNS)
    .select("iteration_id")
    .where("work_item_id", "=", itemId)
    .orderBy("created_at")
    .orderBy("id")
    .execute();
}

export async function countEntries(db: Database, itemId: string) {
  return db
    .selectFrom("log_entries")
    .select((eb) => ["iteration_id", eb.cast<number>(eb.fn.countAll(), "integer").as("count")])
    .where("work_item_id", "=", itemId)
    .groupBy("iteration_id")
    .execute();
}

export async function findIterationId(db: Database, itemId: string, position: number) {
  return db
    .selectFrom("iterations")
    .select("id")
    .where("work_item_id", "=", itemId)
    .where("position", "=", position)
    .executeTakeFirst();
}

// One stream of events, newest first. An entry.added event also carries its entry's current text.
// Ordered by the event id, which is the real write order (R36).
export async function streamPage(
  db: Database,
  iterationId: string,
  { filter, before, limit }: StreamQuery,
) {
  let query = db
    .selectFrom("events")
    .leftJoin("log_entries", (join) =>
      join
        .on("events.action", "=", "entry.added")
        .on("log_entries.id", "=", sql<string>`(events.payload->>'entry_id')::uuid`),
    )
    .select([
      "events.id",
      "events.action",
      "events.actor_type",
      "events.actor_user_id",
      "events.payload",
      "events.created_at",
      "log_entries.id as entry_id",
      "log_entries.kind as entry_kind",
      "log_entries.body as entry_body",
      "log_entries.author_type as entry_author_type",
      "log_entries.edited_at as entry_edited_at",
    ])
    .where("events.iteration_id", "=", iterationId);

  // "\_" is a literal underscore; a plain "_" in LIKE matches any character.
  if (filter === "log") query = query.where("events.action", "=", "entry.added");
  if (filter === "git") query = query.where("events.action", "like", "git\\_ref.%");
  if (filter === "events") {
    query = query
      .where("events.action", "!=", "entry.added")
      .where("events.action", "not like", "git\\_ref.%");
  }
  if (before) query = query.where("events.id", "<", before);

  return query.orderBy("events.id", "desc").limit(limit).execute();
}
