import { useState } from "react";
import { Link } from "react-router";
import { SkeletonCard } from "../../components/Skeleton";
import { useDelayed } from "../../lib/use-delayed";
import { useActivity } from "../account/queries";
import { formatWhen } from "./helpers";
import { ITERATION } from "./iterations";

// "Pick up where you left off": the open round that the person wrote in last, in this workspace.
type Props = {
  workspaceId: string;
  keyPrefix: string;
  expected: boolean; // keep the place of the card while the activity loads
};

export function PickUp({ workspaceId, keyPrefix, expected }: Props) {
  const activity = useActivity();
  const [copied, setCopied] = useState<"idle" | "copied" | "failed">("idle");
  const item = activity.data?.open_items.find((entry) => entry.workspace_id === workspaceId);
  const skeleton = useDelayed(activity.isPending && expected);
  if (skeleton) {
    return (
      <div className="pickup-skeleton" role="status" aria-label="Loading where you left off">
        <SkeletonCard widths={["22%", "48%", "35%", "64%"]} />
      </div>
    );
  }
  if (!item) return null;

  const round = item.current_iteration;
  const type = round ? ITERATION[round.type] : null;
  const wrote = activity.data?.recent.find(
    (entry) => entry.workspace_id === workspaceId && entry.number === item.number,
  );
  const key = item.key || `${keyPrefix}-${item.number}`;

  async function copy() {
    const text = [
      `# ${key} ${item?.title}`,
      round && type ? `round: ${round.position} ${type.label.toLowerCase()}, open` : null,
      item?.next_stage ? `next: ${item.next_stage.name}` : null,
    ]
      .filter(Boolean)
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied("copied");
    } catch {
      setCopied("failed");
    }
    window.setTimeout(() => setCopied("idle"), 1600);
  }

  return (
    <section className="pickup" aria-label="Pick up where you left off">
      <p className="k3">Pick up where you left off</p>
      <h2>
        <span className="tl-mono">{key}</span> {item.title}
      </h2>
      <p className="k2">
        {round && type ? `Round ${round.position} open, ${type.label}` : ""}
        {wrote ? ` · You wrote, ${formatWhen(wrote.created_at, new Date())}` : ""}
      </p>
      {wrote && <p className="pickup-note">{wrote.excerpt}</p>}
      <div className="pickup-foot">
        {item.next_stage && (
          <span className="k2">
            Next stage <strong>{item.next_stage.name}</strong>
          </span>
        )}
        <span className="pickup-actions">
          <button type="button" className="btn btn-secondary" aria-live="polite" onClick={copy}>
            {copied === "copied"
              ? "Copied"
              : copied === "failed"
                ? "Copy from the item"
                : "Copy for Claude Code"}
          </button>
          <Link className="btn btn-primary" to={`/w/${workspaceId}/items/${item.number}`}>
            Resume
          </Link>
        </span>
      </div>
    </section>
  );
}
