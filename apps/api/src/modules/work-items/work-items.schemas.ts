import { z } from "zod";
import { workspaceParamsSchema } from "../workspaces/workspaces.schemas";

// Must match the iterations_type_valid CHECK in migration 0002.
export const ITERATION_TYPES = [
  "initial_integration",
  "ui_fixes",
  "improvement",
  "bug_fix",
  "requirement_update",
] as const;

// Limits match the work_items_title_length and work_items_description_length CHECKs.
export const createWorkItemSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(10000).optional(),
  iteration_type: z.enum(ITERATION_TYPES).default("initial_integration"),
});

export type CreateWorkItemBody = z.infer<typeof createWorkItemSchema>;

// Postgres integer tops out at 2147483647; anything larger would fail in SQL with a 500.
export const workItemParamsSchema = workspaceParamsSchema.extend({
  number: z.coerce.number().int().positive().max(2_147_483_647),
});
