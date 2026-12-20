import { z } from "zod";
import { workItemParamsSchema } from "../work-items/work-items.schemas";
import { branchSchema } from "./branch";

// Must match the git_refs_mr_state_valid CHECK in migration 0002.
export const MR_STATES = ["open", "merged", "closed"] as const;

export const gitRefParamsSchema = workItemParamsSchema.extend({ refId: z.uuid() });

// `title` is the optional message (U29).
const titled = branchSchema.extend({ title: z.string().trim().min(1).max(500).optional() });

// `kind` selects the shape: each kind has its own `ref` format, and only a merge request
// accepts mr_state.
export const addGitRefSchema = z.discriminatedUnion("kind", [
  titled.extend({ kind: z.literal("branch") }).strict(),
  titled
    .extend({
      kind: z.literal("commit"),
      // Lower case, so the same SHA can't be added twice with different letters.
      ref: z
        .string()
        .trim()
        .toLowerCase()
        .regex(/^[0-9a-f]{7,64}$/, "Use a commit SHA of 7 to 64 hex characters"),
    })
    .strict(),
  titled
    .extend({
      kind: z.literal("merge_request"),
      ref: z
        .string()
        .trim()
        .regex(/^[1-9]\d{0,9}$/, "Use the merge request number"),
      mr_state: z.enum(MR_STATES).default("open"),
    })
    .strict(),
]);
export type AddGitRefBody = z.infer<typeof addGitRefSchema>;

export const updateGitRefSchema = z.object({ mr_state: z.enum(MR_STATES) });
export type UpdateGitRefBody = z.infer<typeof updateGitRefSchema>;
