// The text is plain Markdown, so it fits every tool.
export const COPY_LABEL = "Copy for agent";
export const COPY_TIP = "Formatted for Claude Code, Cursor, Antigravity, or any agent";

export type CopyState = "idle" | "copying" | "copied" | "failed";

// slow: the copy has taken long enough to say so (see useDelayed).
export function copyLabel(state: CopyState, slow: boolean, idle: string) {
  if (state === "copied") return "Copied";
  if (state === "failed") return "Could not copy";
  return slow ? "Copying" : idle;
}
