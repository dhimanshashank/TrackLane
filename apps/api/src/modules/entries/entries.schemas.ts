import { z } from "zod";
import { workItemParamsSchema } from "../work-items/work-items.schemas";

// Must match the log_entries_kind_valid CHECK in migration 0002.
export const ENTRY_KINDS = ["progress", "decision", "blocker", "context"] as const;

export const entryBodySchema = z.string().trim().min(1).max(20000);

export const entryParamsSchema = workItemParamsSchema.extend({ entryId: z.uuid() });

export const addEntrySchema = z.object({
  kind: z.enum(ENTRY_KINDS),
  body: entryBodySchema,
  blocked_stage_id: z.uuid().optional(),
});
export type AddEntryBody = z.infer<typeof addEntrySchema>;

export const updateEntrySchema = z
  .object({ kind: z.enum(ENTRY_KINDS).optional(), body: entryBodySchema.optional() })
  .refine((body) => Object.keys(body).length > 0, "Send at least one field to update");
export type UpdateEntryBody = z.infer<typeof updateEntrySchema>;
