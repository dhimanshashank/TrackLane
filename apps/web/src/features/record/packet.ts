import type { RecordItem, Round, StreamEvent } from "../../api/record";
import { ITERATION } from "../items/iterations";
import { ENTRY_KIND, STAGE_LABEL, STATUS_LABEL } from "./helpers";

// Plain text for a person to paste into an AI tool. Only what the person wrote in TrackLane:
// titles, stages, branch names, merge request numbers and log entries. No source code.
// `log` is a page of the stream, newest first.
export function buildPacket(key: string, item: RecordItem, round: Round, log: StreamEvent[]) {
  const lines: string[] = [`# ${key} ${item.title}`, `Status: ${STATUS_LABEL[item.status]}`];
  if (item.description) lines.push("", item.description);

  lines.push("", `## Round ${round.position}: ${ITERATION[round.type].label}`);
  if (round.summary) lines.push(round.summary);

  if (round.stages.length > 0) {
    lines.push("", "### Stages");
    for (const stage of round.stages) {
      const box = { done: "[x]", blocked: "[!]", in_progress: "[ ]", pending: "[ ]" }[stage.status];
      lines.push(`- ${box} ${stage.name} (${STAGE_LABEL[stage.status]})`);
    }
  }

  if (round.git_refs.length > 0) {
    lines.push("", "### Git");
    for (const ref of round.git_refs) {
      const shown =
        ref.kind === "merge_request" ? `!${ref.ref} ${ref.mr_state ?? ""}`.trim() : ref.ref;
      lines.push(`- ${ref.kind}: ${shown}`);
    }
  }

  // The stream is newest first. A reader wants the oldest first.
  const entries = log.flatMap((event) => (event.entry ? [event.entry] : [])).reverse();
  if (entries.length > 0) {
    lines.push("", "### Log");
    for (const entry of entries) lines.push(`- [${ENTRY_KIND[entry.kind].label}] ${entry.body}`);
  }

  lines.push("", "References only. No source code is included.");
  return lines.join("\n");
}
