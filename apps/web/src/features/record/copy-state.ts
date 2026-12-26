export type CopyState = "idle" | "copying" | "copied" | "failed";

// slow: the copy has taken long enough to say so (see useDelayed).
export function copyLabel(state: CopyState, slow: boolean, idle: string) {
  if (state === "copied") return "Copied";
  if (state === "failed") return "Could not copy";
  return slow ? "Copying" : idle;
}
