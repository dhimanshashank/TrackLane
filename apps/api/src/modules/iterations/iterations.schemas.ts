import { z } from "zod";
import { entryBodySchema } from "../entries/entries.schemas";
import { branchSchema } from "../git-refs/branch";
import { ITERATION_TYPES } from "../work-items/work-items.schemas";

export const startIterationSchema = z.object({
  type: z.enum(ITERATION_TYPES),
  why: entryBodySchema,
  // Missing: keep the branches of the last iteration.
  branch: branchSchema.optional(),
  carry_over: z.boolean().default(true),
});
export type StartIterationBody = z.infer<typeof startIterationSchema>;
