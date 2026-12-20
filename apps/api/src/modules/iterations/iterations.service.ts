import type { Database } from "@tracklane/db";
import { createEntry } from "../entries/entries.service";
import * as eventRepo from "../events/events.repository";
import * as gitRefRepo from "../git-refs/git-refs.repository";
import { lockItem } from "../work-items/lock-item";
import * as itemRepo from "../work-items/work-items.repository";
import type { Membership } from "../workspaces/workspaces.repository";
import * as iterationRepo from "./iterations.repository";
import type { StartIterationBody } from "./iterations.schemas";

// Close, open, copy, log, record: all or nothing (U25).
export async function startIteration(
  db: Database,
  workspace: Membership,
  userId: string,
  number: number,
  input: StartIterationBody,
) {
  return db.transaction().execute(async (trx) => {
    const item = await lockItem(trx, workspace.id, number);
    const last = await iterationRepo.findLatestIteration(trx, item.id);

    // Close before insert: the database allows one open iteration per item (D10).
    const closed = await itemRepo.closeOpenIteration(trx, item.id);

    const iteration = await itemRepo.insertIteration(trx, {
      workspace_id: workspace.id,
      work_item_id: item.id,
      position: last.position + 1,
      type: input.type,
    });

    const parent = {
      workspace_id: workspace.id,
      work_item_id: item.id,
      iteration_id: iteration.id,
    };
    const actor = { actor_type: "user", actor_user_id: userId };

    const gitRefs = input.branch
      ? [await gitRefRepo.insertGitRef(trx, { ...parent, kind: "branch", ...input.branch })]
      : await iterationRepo.copyBranches(trx, last.id, iteration.id);

    const stages = input.carry_over
      ? await iterationRepo.copyUnfinishedStages(trx, last.id, iteration.id)
      : [];
    stages.sort((a, b) => a.position - b.position);

    await eventRepo.insertEvent(trx, {
      ...parent,
      ...actor,
      action: "iteration.started",
      payload: JSON.stringify({
        closed_iteration_id: closed?.id ?? null,
        after: {
          position: iteration.position,
          type: iteration.type,
          branches: gitRefs.map(({ repo, ref }) => ({ repo, ref })),
          stages: stages.map((stage) => stage.name),
        },
      }),
    });

    // The "why" is the first entry of the new iteration.
    const entry = await createEntry(trx, parent, userId, { kind: "context", body: input.why });

    // New work on a done item means that it is not done any more.
    if (item.status === "done") {
      const after = { status: "in_progress" };
      await itemRepo.updateWorkItem(trx, item.id, { ...after, completed_at: null });
      await eventRepo.insertEvent(trx, {
        ...parent,
        ...actor,
        action: "work_item.updated",
        payload: JSON.stringify({ before: { status: item.status }, after }),
      });
    }

    return { ...iteration, git_refs: gitRefs, stages, entries: [entry] };
  });
}
