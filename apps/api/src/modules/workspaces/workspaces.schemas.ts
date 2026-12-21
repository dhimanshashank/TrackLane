import { z } from "zod";

export const workspaceParamsSchema = z.object({
  workspaceId: z.uuid(),
});

// Limits match the workspaces_name_length and workspaces_key_prefix_format CHECKs.
export const updateWorkspaceSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    key_prefix: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2,5}$/, "Use 2 to 5 letters")
      .optional(),
  })
  .refine((body) => Object.keys(body).length > 0, "Send at least one field to update");

export type UpdateWorkspaceBody = z.infer<typeof updateWorkspaceSchema>;
