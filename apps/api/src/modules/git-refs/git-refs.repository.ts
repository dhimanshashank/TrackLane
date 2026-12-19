import type { Insertable } from "kysely";
import type { Database, DB } from "@tracklane/db";

const GIT_REF_COLUMNS = [
  "id",
  "kind",
  "repo",
  "ref",
  "title",
  "url",
  "mr_state",
  "created_at",
] as const;

export async function insertGitRef(trx: Database, values: Insertable<DB["git_refs"]>) {
  return trx
    .insertInto("git_refs")
    .values(values)
    .returning(GIT_REF_COLUMNS)
    .executeTakeFirstOrThrow();
}
