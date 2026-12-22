import { sql, type Database } from "@tracklane/db";
import { GIT_REF_COLUMNS } from "../git-refs/git-refs.repository";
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

// carried_from_round: the position of the iteration this stage was copied from (the "↩R3").
export async function listStages(db: Database, itemId: string) {
  return db
    .selectFrom("stages")
    .leftJoin("stages as source", "source.id", "stages.carried_from_stage_id")
    .leftJoin("iterations as source_iteration", "source_iteration.id", "source.iteration_id")
    .select([
      "stages.id",
      "stages.position",
      "stages.name",
      "stages.status",
      "stages.completed_at",
      "stages.iteration_id",
      "source_iteration.position as carried_from_round",
    ])
    .where("stages.work_item_id", "=", itemId)
    .orderBy("stages.position")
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

// One row per iteration, kind and author type. The service adds them up for the filter chips.
export async function countEntries(db: Database, itemId: string) {
  return db
    .selectFrom("log_entries")
    .select((eb) => [
      "iteration_id",
      "kind",
      "author_type",
      eb.cast<number>(eb.fn.countAll(), "integer").as("count"),
    ])
    .where("work_item_id", "=", itemId)
    .groupBy(["iteration_id", "kind", "author_type"])
    .execute();
}

// The newest decision and the newest blocker of each iteration, for the briefing strip.
// Only the start of the text: a body can be 20,000 characters and the strip shows two lines.
export async function latestKeyEntries(db: Database, itemId: string) {
  return db
    .selectFrom("log_entries")
    .distinctOn(["iteration_id", "kind"])
    .select([
      "iteration_id",
      "kind",
      "id",
      "author_type",
      "created_at",
      sql<string>`left(body, 300)`.as("excerpt"),
    ])
    .where("work_item_id", "=", itemId)
    .where("kind", "in", ["decision", "blocker"])
    .orderBy("iteration_id")
    .orderBy("kind")
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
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
  // The chips of the stream filter bar. They read the entry, so they need the join above.
  if (filter === "key") query = query.where("log_entries.kind", "in", ["decision", "blocker"]);
  if (filter === "notes") query = query.where("log_entries.kind", "in", ["progress", "context"]);
  if (filter === "agent") query = query.where("log_entries.author_type", "=", "agent");
  if (filter === "git") query = query.where("events.action", "like", "git\\_ref.%");
  if (filter === "events") {
    query = query
      .where("events.action", "!=", "entry.added")
      .where("events.action", "not like", "git\\_ref.%");
  }
  if (before) query = query.where("events.id", "<", before);

  return query.orderBy("events.id", "desc").limit(limit).execute();
}
