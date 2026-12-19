import type { Insertable } from "kysely";
import type { Database, DB } from "@tracklane/db";

// Append-only audit log (D1). Call it inside the same transaction as the change it records.
export async function insertEvent(db: Database, values: Insertable<DB["events"]>) {
  await db.insertInto("events").values(values).execute();
}
