import type { Insertable, UpdateObject } from "kysely";
import { sql, type Database, type DB } from "@tracklane/db";

export async function insertWorkspace(db: Database, values: Insertable<DB["workspaces"]>) {
  return db
    .insertInto("workspaces")
    .values(values)
    .returning(["id", "name", "key_prefix"])
    .executeTakeFirstOrThrow();
}

export async function insertMember(db: Database, values: Insertable<DB["workspace_members"]>) {
  return db.insertInto("workspace_members").values(values).execute();
}

const MEMBERSHIP_COLUMNS = [
  "workspaces.id",
  "workspaces.name",
  "workspaces.key_prefix",
  "workspace_members.role",
] as const;

export async function findMembership(db: Database, workspaceId: string, userId: string) {
  return db
    .selectFrom("workspace_members")
    .innerJoin("workspaces", "workspaces.id", "workspace_members.workspace_id")
    .select(MEMBERSHIP_COLUMNS)
    .where("workspace_members.workspace_id", "=", workspaceId)
    .where("workspace_members.user_id", "=", userId)
    .executeTakeFirst();
}

export type Membership = NonNullable<Awaited<ReturnType<typeof findMembership>>>;

// item_count is for the profile page: how much each workspace holds.
export async function listWorkspacesForUser(db: Database, userId: string) {
  return db
    .selectFrom("workspace_members")
    .innerJoin("workspaces", "workspaces.id", "workspace_members.workspace_id")
    .select(MEMBERSHIP_COLUMNS)
    .select((eb) =>
      eb
        .selectFrom("work_items")
        .select((c) => c.cast<number>(c.fn.countAll(), "integer").as("n"))
        .whereRef("work_items.workspace_id", "=", "workspaces.id")
        .as("item_count"),
    )
    .where("workspace_members.user_id", "=", userId)
    .orderBy("workspaces.created_at")
    .execute();
}

// "No key update" still lets other transactions insert rows that point at this workspace.
export async function lockWorkspace(trx: Database, workspaceId: string) {
  return trx
    .selectFrom("workspaces")
    .select(["name", "key_prefix"])
    .where("id", "=", workspaceId)
    .forNoKeyUpdate()
    .executeTakeFirstOrThrow();
}

export async function updateWorkspace(
  trx: Database,
  workspaceId: string,
  changes: UpdateObject<DB, "workspaces">,
) {
  return trx
    .updateTable("workspaces")
    .set({ ...changes, updated_at: sql<Date>`now()` })
    .where("id", "=", workspaceId)
    .returning(["name", "key_prefix"])
    .executeTakeFirstOrThrow();
}

export async function countOwnedWorkspaces(db: Database, userId: string) {
  const row = await db
    .selectFrom("workspace_members")
    .select((eb) => eb.cast<number>(eb.fn.countAll(), "integer").as("n"))
    .where("user_id", "=", userId)
    .where("role", "=", "owner")
    .executeTakeFirstOrThrow();
  return row.n;
}

// No email: until teams arrive, nobody else may see it.
export async function listMembers(db: Database, workspaceId: string) {
  return db
    .selectFrom("workspace_members")
    .innerJoin("users", "users.id", "workspace_members.user_id")
    .select([
      "users.id as user_id",
      "users.first_name",
      "users.last_name",
      "workspace_members.role",
      "workspace_members.created_at as joined_at",
    ])
    .where("workspace_members.workspace_id", "=", workspaceId)
    .orderBy("workspace_members.created_at")
    .execute();
}
