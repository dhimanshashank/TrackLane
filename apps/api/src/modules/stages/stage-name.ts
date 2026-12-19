import { z } from "zod";

// Matches the stages_name_length CHECK. In its own file because the create-item schema and the
// stage schemas both need it, and the stage schemas already import the item ones.
export const stageNameSchema = z.string().trim().min(1).max(200);
