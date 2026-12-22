import { z } from "zod";
import { workItemParamsSchema } from "../work-items/work-items.schemas";

// log: every entry. key: decisions and blockers. notes: progress and context. agent: entries
// written by a coding agent. git: commits, branches and merge requests. events: the rest.
export const STREAM_FILTERS = ["all", "log", "key", "notes", "agent", "git", "events"] as const;

export const streamParamsSchema = workItemParamsSchema.extend({
  position: z.coerce.number().int().positive().max(2_147_483_647),
});

export const streamQuerySchema = z.object({
  filter: z.enum(STREAM_FILTERS).default("all"),
  // An event id from next_cursor. bigint ids arrive as strings; 18 digits always fit in SQL.
  before: z
    .string()
    .regex(/^[1-9]\d{0,17}$/, "Invalid cursor")
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type StreamQuery = z.infer<typeof streamQuerySchema>;
