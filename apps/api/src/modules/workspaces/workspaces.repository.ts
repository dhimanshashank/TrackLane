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
