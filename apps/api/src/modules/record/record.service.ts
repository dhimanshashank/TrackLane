import type { Database } from "@tracklane/db";
import { notFound } from "../../lib/errors";
import { toKey } from "../../lib/item-key";
import * as itemRepo from "../work-items/work-items.repository";
import type { Membership } from "../workspaces/workspaces.repository";
import * as recordRepo from "./record.repository";
import type { StreamQuery } from "./record.schemas";

const itemNotFound = () => notFound("Work item not found", "WORK_ITEM_NOT_FOUND");

// Rows of one iteration, without the iteration_id that was only needed for grouping.
function inIteration<T extends { iteration_id: string }>(rows: T[], iterationId: string) {
  return rows
    .filter((row) => row.iteration_id === iterationId)
    .map(({ iteration_id: _, ...row }) => row);
}

// The work item record (U18–U22).
export async function getRecord(db: Database, workspace: Membership, number: number) {
  // Repeatable read: all five queries see the same moment, even while someone else writes.
  return db
    .transaction()
    .setIsolationLevel("repeatable read")
    .execute(async (trx) => {
      const item = await recordRepo.findRecordItem(trx, workspace.id, number);
      if (!item) throw itemNotFound();

      // One after another: a transaction has one connection.
      const iterations = await recordRepo.listIterations(trx, item.id);
      const stages = await recordRepo.listStages(trx, item.id);
      const gitRefs = await recordRepo.listGitRefs(trx, item.id);
      const counts = await recordRepo.countEntries(trx, item.id);
      const entryCounts = new Map(counts.map((row) => [row.iteration_id, row.count]));

      return {
        item: { ...item, key: toKey(workspace.key_prefix, item.number) },
        iterations: iterations.map((iteration) => ({
          ...iteration,
          entry_count: entryCounts.get(iteration.id) ?? 0,
          stages: inIteration(stages, iteration.id),
          git_refs: inIteration(gitRefs, iteration.id),
        })),
      };
    });
}

export async function getStream(
  db: Database,
  workspace: Membership,
  number: number,
  position: number,
  query: StreamQuery,
) {
  const item = await itemRepo.findWorkItemByNumber(db, workspace.id, number);
  if (!item) throw itemNotFound();

  const iteration = await recordRepo.findIterationId(db, item.id, position);
  if (!iteration) throw notFound("Iteration not found", "ITERATION_NOT_FOUND");

  // One extra row tells us whether there is a next page.
  const rows = await recordRepo.streamPage(db, iteration.id, { ...query, limit: query.limit + 1 });
  const page = rows.slice(0, query.limit);

  return {
    items: page.map(
      ({ entry_id, entry_kind, entry_body, entry_author_type, entry_edited_at, ...event }) => ({
        ...event,
        entry: entry_id
          ? {
              id: entry_id,
              kind: entry_kind,
              body: entry_body,
              author_type: entry_author_type,
              edited_at: entry_edited_at,
            }
          : null,
      }),
    ),
    next_cursor: rows.length > query.limit ? page[page.length - 1]!.id : null,
  };
}
