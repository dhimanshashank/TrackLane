import { z } from "zod";

export const workspaceParamsSchema = z.object({
  workspaceId: z.uuid(),
});

// Limits match the workspaces_name_length and workspaces_key_prefix_format CHECKs.
const nameField = z.string().trim().min(1).max(100);
const keyPrefixField = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{2,5}$/, "Use 2 to 5 letters");

export const createWorkspaceSchema = z.object({ name: nameField, key_prefix: keyPrefixField });

export const updateWorkspaceSchema = z
  .object({
    name: nameField.optional(),
    key_prefix: keyPrefixField.optional(),
  })
  .refine((body) => Object.keys(body).length > 0, "Send at least one field to update");

export type UpdateWorkspaceBody = z.infer<typeof updateWorkspaceSchema>;

export type CreateWorkspaceBody = z.infer<typeof createWorkspaceSchema>;
