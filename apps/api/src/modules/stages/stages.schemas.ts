import { z } from "zod";
import { workItemParamsSchema } from "../work-items/work-items.schemas";
import { stageNameSchema } from "./stage-name";

// Must match the stages_status_valid CHECK in migration 0002.
export const STAGE_STATUSES = ["pending", "in_progress", "done", "blocked"] as const;

export const stageParamsSchema = workItemParamsSchema.extend({ stageId: z.uuid() });

export const addStageSchema = z.object({ name: stageNameSchema });

export type AddStageBody = z.infer<typeof addStageSchema>;

export const updateStageSchema = z
  .object({
    name: stageNameSchema.optional(),
    status: z.enum(STAGE_STATUSES).optional(),
  })
  .refine((body) => Object.keys(body).length > 0, "Send at least one field to update");

export type UpdateStageBody = z.infer<typeof updateStageSchema>;
