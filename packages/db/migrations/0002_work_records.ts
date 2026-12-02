import { type Kysely, sql } from "kysely";

// Migration 0002: work records (work_items, iterations, stages, log_entries, git_refs, events).
// Frozen in time like 0001: no app imports, Kysely<any>, value lists written out.
//
// The tenant chain (D12, D19): every child row carries its parents' keys, and one composite
// foreign key checks them together, so nothing can point across work items or workspaces.
//   work_items  UNIQUE (id, workspace_id)
//   iterations  FK (work_item_id, workspace_id) → work_items, UNIQUE (id, work_item_id, workspace_id)
//   children    FK (iteration_id, work_item_id, workspace_id) → iterations
// A composite FK pairs columns by position: the 1st source column with the 1st target column, and so on.

export async function up(db: Kysely<any>): Promise<void> {
  await createWorkItems(db);
  await createIterations(db);
  await createStages(db);
  await createLogEntries(db);
  await createGitRefs(db);
  await createEvents(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("events").execute();
  await db.schema.dropTable("git_refs").execute();
  await db.schema.dropTable("log_entries").execute();
  await db.schema.dropTable("stages").execute();
  await db.schema.dropTable("iterations").execute();
  await db.schema.dropTable("work_items").execute();
}

async function createWorkItems(db: Kysely<any>) {
  await db.schema
    .createTable("work_items")
    .addColumn("id", "uuid", (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn("workspace_id", "uuid", (col) => col.notNull())
    .addColumn("number", "integer", (col) => col.notNull())
    .addColumn("title", "text", (col) => col.notNull())
    .addColumn("description", "text")
    .addColumn("status", "text", (col) => col.notNull().defaultTo("in_progress"))
    .addColumn("completed_at", "timestamptz")
    .addColumn("external_source", "text")
    .addColumn("external_id", "text")
    .addColumn("last_entry_at", "timestamptz", (col) => col.notNull().defaultTo(sql`now()`))
    .addColumn("created_by", "uuid", (col) => col.notNull())
    .addColumn("created_at", "timestamptz", (col) => col.notNull().defaultTo(sql`now()`))
    .addColumn("updated_at", "timestamptz", (col) => col.notNull().defaultTo(sql`now()`))
    .addUniqueConstraint("work_items_workspace_id_number_key", ["workspace_id", "number"])
    .addUniqueConstraint("work_items_id_workspace_id_key", ["id", "workspace_id"])
    .addUniqueConstraint("work_items_external_link_key", [
      "workspace_id",
      "external_source",
      "external_id",
    ])
    .addForeignKeyConstraint(
      "work_items_workspace_id_fkey",
      ["workspace_id"],
      "workspaces",
      ["id"],
      (fk) => fk.onDelete("cascade"),
    )
    .addForeignKeyConstraint("work_items_created_by_fkey", ["created_by"], "users", ["id"], (fk) =>
      fk.onDelete("no action"),
    )
    .addCheckConstraint("work_items_number_positive", sql`number > 0`)
    .addCheckConstraint("work_items_title_length", sql`char_length(title) between 1 and 200`)
    .addCheckConstraint("work_items_description_length", sql`char_length(description) <= 10000`)
    .addCheckConstraint(
      "work_items_status_valid",
      sql`status in ('in_progress', 'blocked', 'done')`,
    )
    .addCheckConstraint(
      "work_items_completed_at_matches_status",
      sql`(status = 'done') = (completed_at is not null)`,
    )
    .addCheckConstraint("work_items_external_source_valid", sql`external_source in ('clickup')`)
    .addCheckConstraint(
      "work_items_external_link_complete",
      sql`(external_source is null) = (external_id is null)`,
    )
    .execute();

  await db.schema
    .createIndex("work_items_list_idx")
    .on("work_items")
    .columns(["workspace_id", "status", "last_entry_at desc"])
    .execute();
}

async function createIterations(db: Kysely<any>) {
  await db.schema
    .createTable("iterations")
    .addColumn("id", "uuid", (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn("workspace_id", "uuid", (col) => col.notNull())
    .addColumn("work_item_id", "uuid", (col) => col.notNull())
    .addColumn("position", "integer", (col) => col.notNull())
    .addColumn("type", "text", (col) => col.notNull())
    .addColumn("summary", "text")
    .addColumn("started_at", "timestamptz", (col) => col.notNull().defaultTo(sql`now()`))
    .addColumn("closed_at", "timestamptz")
    .addUniqueConstraint("iterations_id_work_item_workspace_key", [
      "id",
      "work_item_id",
      "workspace_id",
    ])
    .addUniqueConstraint("iterations_work_item_position_key", ["work_item_id", "position"])
    .addForeignKeyConstraint(
      "iterations_work_item_fkey",
      ["work_item_id", "workspace_id"],
      "work_items",
      ["id", "workspace_id"],
      (fk) => fk.onDelete("cascade"),
    )
    .addCheckConstraint("iterations_position_positive", sql`position > 0`)
    .addCheckConstraint(
      "iterations_type_valid",
      sql`type in ('initial_integration', 'ui_fixes', 'improvement', 'bug_fix', 'requirement_update')`,
    )
    .addCheckConstraint("iterations_summary_length", sql`char_length(summary) between 1 and 300`)
    .addCheckConstraint(
      "iterations_closed_after_started",
      sql`closed_at is null or closed_at >= started_at`,
    )
    .execute();

  await db.schema
    .createIndex("iterations_one_open_per_item")
    .on("iterations")
    .column("work_item_id")
    .unique()
    // sql.ref: Kysely only accepts the index's own columns by name here, so closed_at is passed as a reference.
    .where(sql.ref("closed_at"), "is", null)
    .execute();
}

async function createStages(db: Kysely<any>) {
  await db.schema
    .createTable("stages")
    .addColumn("id", "uuid", (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn("workspace_id", "uuid", (col) => col.notNull())
    .addColumn("work_item_id", "uuid", (col) => col.notNull())
    .addColumn("iteration_id", "uuid", (col) => col.notNull())
    .addColumn("position", "integer", (col) => col.notNull())
    .addColumn("name", "text", (col) => col.notNull())
    .addColumn("status", "text", (col) => col.notNull().defaultTo("pending"))
    .addColumn("completed_at", "timestamptz")
    // Set on a copy made when a new iteration carries over unfinished stages (R21, D8).
    .addColumn("carried_from_stage_id", "uuid")
    .addColumn("created_at", "timestamptz", (col) => col.notNull().defaultTo(sql`now()`))
    .addUniqueConstraint("stages_iteration_position_key", ["iteration_id", "position"])
    .addForeignKeyConstraint(
      "stages_iteration_fkey",
      ["iteration_id", "work_item_id", "workspace_id"],
      "iterations",
      ["id", "work_item_id", "workspace_id"],
      (fk) => fk.onDelete("cascade"),
    )
    .addForeignKeyConstraint(
      "stages_carried_from_stage_id_fkey",
      ["carried_from_stage_id"],
      "stages",
      ["id"],
      (fk) => fk.onDelete("set null"),
    )
    .addCheckConstraint("stages_position_positive", sql`position > 0`)
    .addCheckConstraint("stages_name_length", sql`char_length(name) between 1 and 200`)
    .addCheckConstraint(
      "stages_status_valid",
      sql`status in ('pending', 'in_progress', 'done', 'blocked')`,
    )
    .addCheckConstraint(
      "stages_completed_at_matches_status",
      sql`(status = 'done') = (completed_at is not null)`,
    )
    .execute();
}

async function createLogEntries(db: Kysely<any>) {
  await db.schema
    .createTable("log_entries")
    .addColumn("id", "uuid", (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn("workspace_id", "uuid", (col) => col.notNull())
    .addColumn("work_item_id", "uuid", (col) => col.notNull())
    .addColumn("iteration_id", "uuid", (col) => col.notNull())
    .addColumn("kind", "text", (col) => col.notNull())
    .addColumn("body", "text", (col) => col.notNull())
    .addColumn("author_type", "text", (col) => col.notNull())
    .addColumn("author_user_id", "uuid", (col) => col.notNull())
    .addColumn("edited_at", "timestamptz")
    .addColumn("created_at", "timestamptz", (col) => col.notNull().defaultTo(sql`now()`))
    .addForeignKeyConstraint(
      "log_entries_iteration_fkey",
      ["iteration_id", "work_item_id", "workspace_id"],
      "iterations",
      ["id", "work_item_id", "workspace_id"],
      (fk) => fk.onDelete("cascade"),
    )
    .addForeignKeyConstraint(
      "log_entries_author_user_id_fkey",
      ["author_user_id"],
      "users",
      ["id"],
      (fk) => fk.onDelete("no action"),
    )
    .addCheckConstraint(
      "log_entries_kind_valid",
      sql`kind in ('progress', 'decision', 'blocker', 'context')`,
    )
    .addCheckConstraint("log_entries_author_type_valid", sql`author_type in ('user', 'agent')`)
    .addCheckConstraint("log_entries_body_length", sql`char_length(body) between 1 and 20000`)
    .addCheckConstraint(
      "log_entries_edited_after_created",
      sql`edited_at is null or edited_at >= created_at`,
    )
    .execute();

  await db.schema
    .createIndex("log_entries_stream_idx")
    .on("log_entries")
    .columns(["iteration_id", "created_at desc"])
    .execute();
}

async function createGitRefs(db: Kysely<any>) {
  await db.schema
    .createTable("git_refs")
    .addColumn("id", "uuid", (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn("workspace_id", "uuid", (col) => col.notNull())
    .addColumn("work_item_id", "uuid", (col) => col.notNull())
    .addColumn("iteration_id", "uuid", (col) => col.notNull())
    .addColumn("kind", "text", (col) => col.notNull())
    // Metadata only, never source code.
    .addColumn("repo", "text", (col) => col.notNull())
    // Branch name, commit SHA, or MR number.
    .addColumn("ref", "text", (col) => col.notNull())
    .addColumn("title", "text")
    .addColumn("url", "text")
    // Only for merge requests. 'closed' added so the v0.3 GitLab sync needs no migration.
    .addColumn("mr_state", "text")
    .addColumn("created_at", "timestamptz", (col) => col.notNull().defaultTo(sql`now()`))
    .addUniqueConstraint("git_refs_iteration_kind_repo_ref_key", [
      "iteration_id",
      "kind",
      "repo",
      "ref",
    ])
    .addForeignKeyConstraint(
      "git_refs_iteration_fkey",
      ["iteration_id", "work_item_id", "workspace_id"],
      "iterations",
      ["id", "work_item_id", "workspace_id"],
      (fk) => fk.onDelete("cascade"),
    )
    .addCheckConstraint("git_refs_kind_valid", sql`kind in ('branch', 'commit', 'merge_request')`)
    .addCheckConstraint("git_refs_mr_state_valid", sql`mr_state in ('open', 'merged', 'closed')`)
    .addCheckConstraint(
      "git_refs_mr_state_only_for_mr",
      sql`(kind = 'merge_request') = (mr_state is not null)`,
    )
    .addCheckConstraint("git_refs_repo_length", sql`char_length(repo) between 1 and 500`)
    .addCheckConstraint("git_refs_ref_length", sql`char_length(ref) between 1 and 500`)
    .addCheckConstraint("git_refs_url_format", sql`url ~ '^https?://'`)
    .execute();

  // v0.3 auto-attach finds refs by repository and branch name.
  await db.schema
    .createIndex("git_refs_lookup_idx")
    .on("git_refs")
    .columns(["workspace_id", "repo", "ref"])
    .execute();
}

async function createEvents(db: Kysely<any>) {
  await db.schema
    .createTable("events")
    // bigint identity, not uuid: append-only, high volume, and gives exact insertion order (R36).
    .addColumn("id", "bigint", (col) => col.generatedAlwaysAsIdentity().primaryKey())
    .addColumn("workspace_id", "uuid", (col) => col.notNull())
    .addColumn("work_item_id", "uuid")
    .addColumn("iteration_id", "uuid")
    .addColumn("actor_type", "text", (col) => col.notNull())
    .addColumn("actor_user_id", "uuid")
    // e.g. 'work_item.status_changed'.
    .addColumn("action", "text", (col) => col.notNull())
    // Before and after values (D1). sql`` so the default is the JSON value {}, not a text literal.
    .addColumn("payload", "jsonb", (col) => col.notNull().defaultTo(sql`'{}'::jsonb`))
    .addColumn("created_at", "timestamptz", (col) => col.notNull().defaultTo(sql`now()`))
    .addForeignKeyConstraint(
      "events_workspace_id_fkey",
      ["workspace_id"],
      "workspaces",
      ["id"],
      (fk) => fk.onDelete("cascade"),
    )
    // NO ACTION keeps the history complete: an item or iteration can't be deleted while events
    // point at it, except through a workspace delete, which removes the events too (D14).
    // With a NULL in any column, Postgres skips a composite FK check (MATCH SIMPLE), as optional links need.
    .addForeignKeyConstraint(
      "events_work_item_fkey",
      ["work_item_id", "workspace_id"],
      "work_items",
      ["id", "workspace_id"],
      (fk) => fk.onDelete("no action"),
    )
    .addForeignKeyConstraint(
      "events_iteration_fkey",
      ["iteration_id", "work_item_id", "workspace_id"],
      "iterations",
      ["id", "work_item_id", "workspace_id"],
      (fk) => fk.onDelete("no action"),
    )
    .addForeignKeyConstraint(
      "events_actor_user_id_fkey",
      ["actor_user_id"],
      "users",
      ["id"],
      (fk) => fk.onDelete("no action"),
    )
    .addCheckConstraint(
      "events_iteration_needs_work_item",
      sql`iteration_id is null or work_item_id is not null`,
    )
    .addCheckConstraint("events_actor_type_valid", sql`actor_type in ('user', 'agent', 'system')`)
    .addCheckConstraint(
      "events_actor_user_matches_type",
      sql`(actor_type = 'system') = (actor_user_id is null)`,
    )
    // \\. in the template becomes \. in SQL: a literal dot. A single \. would reach Postgres as "any character".
    .addCheckConstraint("events_action_format", sql`action ~ '^[a-z_]+\\.[a-z_]+$'`)
    .execute();

  await db.schema
    .createIndex("events_workspace_feed_idx")
    .on("events")
    .columns(["workspace_id", "id"])
    .execute();
  await db.schema
    .createIndex("events_work_item_idx")
    .on("events")
    .columns(["work_item_id", "id"])
    .execute();
  await db.schema
    .createIndex("events_iteration_idx")
    .on("events")
    .columns(["iteration_id", "id"])
    .execute();
}
