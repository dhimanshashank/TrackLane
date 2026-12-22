import { z } from "zod";
import { entryBodySchema } from "../entries/entries.schemas";
import { branchSchema } from "../git-refs/branch";
import { ITERATION_TYPES, workItemParamsSchema } from "../work-items/work-items.schemas";

export const startIterationSchema = z.object({
  type: z.enum(ITERATION_TYPES),
  why: entryBodySchema,
  // Missing: keep the branches of the last iteration.
  branch: branchSchema.optional(),
  carry_over: z.boolean().default(true),
});
export type StartIterationBody = z.infer<typeof startIterationSchema>;

export const iterationParamsSchema = workItemParamsSchema.extend({
  position: z.coerce.number().int().positive().max(2_147_483_647),
});

// One line for the round tile. Matches the iterations_summary_length CHECK; null clears it.
export const updateIterationSchema = z.object({
  summary: z.string().trim().min(1).max(300).nullable(),
});
export type UpdateIterationBody = z.infer<typeof updateIterationSchema>;
