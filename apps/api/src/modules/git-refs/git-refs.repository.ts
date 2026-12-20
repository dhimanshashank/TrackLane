import type { Insertable, Selectable, UpdateObject } from "kysely";
import type { Database, DB } from "@tracklane/db";

export const GIT_REF_COLUMNS = [
  "id",
  "kind",
  "repo",
  "ref",
  "title",
  "url",
  "mr_state",
  "created_at",
] as const;

export type GitRef = Pick<Selectable<DB["git_refs"]>, (typeof GIT_REF_COLUMNS)[number]>;

export async function insertGitRef(trx: Database, values: Insertable<DB["git_refs"]>) {
  return trx
    .insertInto("git_refs")
    .values(values)
    .returning(GIT_REF_COLUMNS)
    .executeTakeFirstOrThrow();
}

// Scoped by work item, so a ref id from another item is not found.
export async function findGitRef(trx: Database, itemId: string, refId: string) {
  return trx
    .selectFrom("git_refs")
    .select(GIT_REF_COLUMNS)
    .select("iteration_id")
    .where("id", "=", refId)
    .where("work_item_id", "=", itemId)
    .executeTakeFirst();
}

export async function updateGitRef(
  trx: Database,
  refId: string,
  changes: UpdateObject<DB, "git_refs">,
): Promise<GitRef> {
  return trx
    .updateTable("git_refs")
    .set(changes)
    .where("id", "=", refId)
    .returning(GIT_REF_COLUMNS)
    .executeTakeFirstOrThrow();
}
