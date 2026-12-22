import { z } from "zod";
import { branchSchema } from "../git-refs/branch";
import { stageNameSchema } from "../stages/stage-name";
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
  branch: branchSchema.optional(),
  stages: z.array(stageNameSchema).max(50).default([]),
  clickup_task_id: z.string().trim().min(1).max(100).optional(),
});

export type CreateWorkItemBody = z.infer<typeof createWorkItemSchema>;

// Postgres integer tops out at 2147483647; anything larger would fail in SQL with a 500.
export const workItemParamsSchema = workspaceParamsSchema.extend({
  number: z.coerce.number().int().positive().max(2_147_483_647),
});

// Must match the work_items_status_valid CHECK in migration 0002.
export const WORK_ITEM_STATUSES = ["in_progress", "blocked", "done"] as const;

// A missing field means "leave it alone"; description: null means "clear it".
export const updateWorkItemSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    description: z.string().trim().max(10000).nullable().optional(),
    status: z.enum(WORK_ITEM_STATUSES).optional(),
  })
  .refine((body) => Object.keys(body).length > 0, "Send at least one field to update");

export type UpdateWorkItemBody = z.infer<typeof updateWorkItemSchema>;

// "active" is the list filter for everything that isn't done (U11). It is not a stored status.
export const listWorkItemsQuerySchema = z.object({
  status: z.enum([...WORK_ITEM_STATUSES, "active"]).optional(),
  // The type of the item's newest iteration, the one a list row shows.
  type: z.enum(ITERATION_TYPES).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().optional(),
});

export type ListWorkItemsQuery = z.infer<typeof listWorkItemsQuerySchema>;
