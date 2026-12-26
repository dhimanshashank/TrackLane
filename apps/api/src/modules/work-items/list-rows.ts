import type { Database } from "@tracklane/db";
import * as rowRepo from "./list-rows.repository";

// "Next" is what the person can work on: a started stage, then a new one, and a blocked one only
// when nothing else is left. The stages come in order of position. The web app has the same rule
// (nextStage in helpers.ts).
function nextStage<T extends { status: string }>(stages: T[]) {
  const find = (status: string) => stages.find((stage) => stage.status === status);
  return find("in_progress") ?? find("pending") ?? find("blocked");
}

// Adds what a list row shows beside the item itself (U10, U13).
export async function addRowDetails<T extends { id: string }>(db: Database, items: T[]) {
  if (items.length === 0) return [];
  const itemIds = items.map((item) => item.id);

  // Every item has at least iteration 01 (U16), so this list is not empty.
  const iterations = await rowRepo.latestIterations(db, itemIds);
  const iterationIds = iterations.map((iteration) => iteration.id);
  const [stages, branches, entries] = await Promise.all([
    rowRepo.stagesOfIterations(db, iterationIds),
    rowRepo.newestBranches(db, iterationIds),
    rowRepo.newestEntries(db, itemIds),
  ]);

  const iterationByItem = new Map(iterations.map((row) => [row.work_item_id, row]));
  const branchByIteration = new Map(branches.map((row) => [row.iteration_id, row]));
  const entryByItem = new Map(entries.map((row) => [row.work_item_id, row]));
  const stagesByIteration = new Map<string, typeof stages>();
  for (const stage of stages) {
    const list = stagesByIteration.get(stage.iteration_id);
    if (list) list.push(stage);
    else stagesByIteration.set(stage.iteration_id, [stage]);
  }

  return items.map((item) => {
    const iteration = iterationByItem.get(item.id);
    const itsStages = (iteration && stagesByIteration.get(iteration.id)) || [];
    const next = nextStage(itsStages);
    const branch = iteration && branchByIteration.get(iteration.id);
    const entry = entryByItem.get(item.id);

    return {
      ...item,
      current_iteration: iteration
        ? { position: iteration.position, type: iteration.type, closed_at: iteration.closed_at }
        : null,
      stage_progress: {
        done: itsStages.filter((stage) => stage.status === "done").length,
        total: itsStages.length,
      },
      next_stage: next ? { id: next.id, name: next.name, status: next.status } : null,
      branch: branch ? { repo: branch.repo, ref: branch.ref, url: branch.url } : null,
      last_entry: entry
        ? {
            id: entry.id,
            kind: entry.kind,
            excerpt: entry.excerpt,
            created_at: entry.created_at,
          }
        : null,
    };
  });
}
