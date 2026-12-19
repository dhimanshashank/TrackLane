import type { Insertable, Selectable, UpdateObject } from "kysely";
import type { Database, DB } from "@tracklane/db";

export const STAGE_COLUMNS = ["id", "position", "name", "status", "completed_at"] as const;

export type Stage = Pick<Selectable<DB["stages"]>, (typeof STAGE_COLUMNS)[number]>;

// One INSERT for all stages, not one per stage.
export async function insertStages(
  trx: Database,
  values: Insertable<DB["stages"]>[],
): Promise<Stage[]> {
  return trx.insertInto("stages").values(values).returning(STAGE_COLUMNS).execute();
}

// Safe only while the caller holds the work item's row lock.
export async function nextStagePosition(trx: Database, iterationId: string): Promise<number> {
  const row = await trx
    .selectFrom("stages")
    .select((eb) => eb.fn.max("position").as("last"))
    .where("iteration_id", "=", iterationId)
    .executeTakeFirstOrThrow();

  return (row.last ?? 0) + 1;
}

// The stage plus its iteration's closed_at. Scoped by work item, so a stage id from another item
// is not found.
export async function findStage(
  trx: Database,
  itemId: string,
  stageId: string,
): Promise<(Stage & { iteration_id: string; iteration_closed_at: Date | null }) | undefined> {
  return trx
    .selectFrom("stages")
    .innerJoin("iterations", "iterations.id", "stages.iteration_id")
    .select([
      "stages.id",
      "stages.position",
      "stages.name",
      "stages.status",
      "stages.completed_at",
      "stages.iteration_id",
      "iterations.closed_at as iteration_closed_at",
    ])
    .where("stages.id", "=", stageId)
    .where("stages.work_item_id", "=", itemId)
    .executeTakeFirst();
}

export async function updateStage(
  trx: Database,
  stageId: string,
  changes: UpdateObject<DB, "stages">,
): Promise<Stage> {
  return trx
    .updateTable("stages")
    .set(changes)
    .where("id", "=", stageId)
    .returning(STAGE_COLUMNS)
    .executeTakeFirstOrThrow();
}
