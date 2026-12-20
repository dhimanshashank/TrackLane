import { z } from "zod";

// Limits match the git_refs_* CHECKs in migration 0002. Metadata only, never source code.
// Own file: work-items.schemas imports this, and git-refs.schemas imports from work-items.schemas.
export const branchSchema = z.object({
  repo: z.string().trim().min(1).max(500),
  ref: z.string().trim().min(1).max(500),
  url: z
    .url({ protocol: /^https?$/ })
    .max(2000)
    .optional(),
});
