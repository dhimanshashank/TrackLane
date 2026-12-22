import type { IterationType } from "../../api/work-items";

export const ITERATION = {
  initial_integration: { label: "Initial integration", tone: "init" },
  ui_fixes: { label: "UI fixes", tone: "ui" },
  improvement: { label: "Improvement", tone: "imp" },
  bug_fix: { label: "Bug fix", tone: "bug" },
  requirement_update: { label: "Requirement update", tone: "req" },
} as const satisfies Record<IterationType, { label: string; tone: string }>;

// In the order of the design. ITERATION lists every type (see satisfies), so the keys are all types.
export const ITERATION_TYPES = Object.keys(ITERATION) as IterationType[];
