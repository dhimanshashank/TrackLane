import { type Kysely, sql } from "kysely";

// Migration 0001: identity (users, sessions) and workspaces (workspaces, workspace_members).
// Migrations are frozen in time: never import app code or shared constants here.
// Kysely<any> on purpose: the DB type describes today's schema, but this file must still run unchanged in a year.

export async function up(db: Kysely<any>): Promise<void> {
  await createUsers(db);
  await createSessions(db);
  await createWorkspaces(db);
  await createWorkspaceMembers(db);
}

export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("workspace_members").execute();
  await db.schema.dropTable("workspaces").execute();
  await db.schema.dropTable("sessions").execute();
  await db.schema.dropTable("users").execute();
}

async function createUsers(db: Kysely<any>) {
  await db.schema
    .createTable("users")
    .addColumn("id", "uuid", (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn("email", "text", (col) => col.notNull())
    .addColumn("first_name", "text", (col) => col.notNull())
    .addColumn("last_name", "text")
    .addColumn("password_hash", "text", (col) => col.notNull())
    .addColumn("created_at", "timestamptz", (col) => col.notNull().defaultTo(sql`now()`))
    .addColumn("updated_at", "timestamptz", (col) => col.notNull().defaultTo(sql`now()`))
    // The UNIQUE also creates the index that login uses to find a user by email.
    .addUniqueConstraint("users_email_key", ["email"])
    .addCheckConstraint("users_email_lowercase", sql`email = lower(email)`)
    .addCheckConstraint("users_email_length", sql`char_length(email) <= 254`)
    .addCheckConstraint("users_first_name_length", sql`char_length(first_name) between 1 and 100`)
    .addCheckConstraint("users_last_name_length", sql`char_length(last_name) between 1 and 100`)
    .execute();
}

async function createSessions(db: Kysely<any>) {
  await db.schema
    .createTable("sessions")
    .addColumn("id", "uuid", (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn("user_id", "uuid", (col) => col.notNull())
    // SHA-256 of the cookie token, never the token: a leaked table can't be used to log in.
    .addColumn("token_hash", "text", (col) => col.notNull())
    .addColumn("user_agent", "text")
    .addColumn("ip", sql`inet`)
    .addColumn("created_at", "timestamptz", (col) => col.notNull().defaultTo(sql`now()`))
    .addColumn("last_seen_at", "timestamptz", (col) => col.notNull().defaultTo(sql`now()`))
    .addColumn("expires_at", "timestamptz", (col) => col.notNull())
    .addUniqueConstraint("sessions_token_hash_key", ["token_hash"])
    .addForeignKeyConstraint("sessions_user_id_fkey", ["user_id"], "users", ["id"], (fk) =>
      fk.onDelete("cascade"),
    )
    .execute();

  await db.schema.createIndex("sessions_user_id_idx").on("sessions").column("user_id").execute();
}

async function createWorkspaces(db: Kysely<any>) {
  await db.schema
    .createTable("workspaces")
    .addColumn("id", "uuid", (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn("name", "text", (col) => col.notNull())
    // The "TL" in TL-42. Not unique: a key only means something inside one workspace (D16).
    .addColumn("key_prefix", "text", (col) => col.notNull())
    .addColumn("next_item_number", "integer", (col) => col.notNull().defaultTo(1))
    .addColumn("created_by", "uuid", (col) => col.notNull())
    .addColumn("created_at", "timestamptz", (col) => col.notNull().defaultTo(sql`now()`))
    .addColumn("updated_at", "timestamptz", (col) => col.notNull().defaultTo(sql`now()`))
    .addCheckConstraint("workspaces_name_length", sql`char_length(name) between 1 and 100`)
    // 2 to 5 capital letters, so keys look like TL-42. ~ is Postgres's regex match.
    .addCheckConstraint("workspaces_key_prefix_format", sql`key_prefix ~ '^[A-Z]{2,5}$'`)
    .addCheckConstraint("workspaces_next_item_number_positive", sql`next_item_number > 0`)
    .addForeignKeyConstraint("workspaces_created_by_fkey", ["created_by"], "users", ["id"], (fk) =>
      fk.onDelete("no action"),
    )
    .execute();
}

async function createWorkspaceMembers(db: Kysely<any>) {
  await db.schema
    // JOIN table for users and workspaces
    .createTable("workspace_members")
    .addColumn("workspace_id", "uuid", (col) => col.notNull())
    .addColumn("user_id", "uuid", (col) => col.notNull())
    .addColumn("role", "text", (col) => col.notNull())
    .addColumn("created_at", "timestamptz", (col) => col.notNull().defaultTo(sql`now()`))
    .addPrimaryKeyConstraint("workspace_members_pkey", ["workspace_id", "user_id"])
    .addCheckConstraint("workspace_members_role_valid", sql`role in ('owner', 'member')`)
    // Both CASCADE: a membership means nothing once its workspace or its user is gone.
    .addForeignKeyConstraint(
      "workspace_members_workspace_id_fkey",
      ["workspace_id"],
      "workspaces",
      ["id"],
      (fk) => fk.onDelete("cascade"),
    )
    .addForeignKeyConstraint("workspace_members_user_id_fkey", ["user_id"], "users", ["id"], (fk) =>
      fk.onDelete("cascade"),
    )
    .execute();

  await db.schema
    .createIndex("workspace_members_user_id_idx")
    .on("workspace_members")
    .column("user_id")
    .execute();
}
