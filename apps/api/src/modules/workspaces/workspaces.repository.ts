import type { Insertable } from "kysely";
import type { Database, DB } from "@tracklane/db";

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

export async function listWorkspacesForUser(db: Database, userId: string) {
  return db
    .selectFrom("workspace_members")
    .innerJoin("workspaces", "workspaces.id", "workspace_members.workspace_id")
    .select(MEMBERSHIP_COLUMNS)
    .where("workspace_members.user_id", "=", userId)
    .orderBy("workspaces.created_at")
    .execute();
}
