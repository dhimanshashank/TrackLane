import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { SkeletonLines } from "../../components/Skeleton";
import { useDocumentTitle } from "../../lib/document-title";
import { useDelayed } from "../../lib/use-delayed";
import { ITERATION } from "../items/iterations";
import { useItems } from "../items/queries";
import { COPY_LABEL, copyLabel } from "../record/copy-state";
import { estimateTokens, latestRound, openRound } from "../record/helpers";
import { buildPacket } from "../record/packet";
import { usePacketLog, useRecord } from "../record/queries";
import { useWorkspace } from "../shell/workspace-context";

const TOOLS = [
  { name: "Claude Code", how: "Start claude in the repository and paste it as the first message." },
  { name: "Cursor", how: "Open the agent chat and paste it above your request." },
  { name: "Antigravity", how: "Start a conversation in the agent panel and paste it first." },
];

// The names are those of the plan for v0.5. Nothing here can be called yet, and the page says so.
const PLANNED = [
  {
    call: "get_work_item_context",
    args: "key",
    text: "Reads one item: the open round, its decisions and what is not finished.",
  },
  {
    call: "log_entry",
    args: "key, kind, body",
    text: "Writes progress, a decision or a blocker to the open round, under the agent’s name.",
  },
  {
    call: "update_stage",
    args: "key, stage, status",
    text: "Moves a stage on, or marks it as blocked.",
  },
];

// "MCP & agents": what works today (copy and paste), and what v0.5 adds.
export function AgentPage() {
  const workspace = useWorkspace();
  useDocumentTitle("MCP & agents");
  const items = useItems(workspace.id, "active");
  const [params, setParams] = useSearchParams();

  const rows = items.data?.pages.flatMap((page) => page.items) ?? [];
  // In the address, so a reload keeps the item. An unknown number shows the newest item.
  const picked = rows.find((row) => String(row.number) === params.get("item")) ?? rows[0];
  const skeleton = useDelayed(items.isPending);

  return (
    <div className="agent-page">
      <header>
        <h1>Hand a round to your agent</h1>
        <p className="k2">
          Your agent was not there for the earlier decisions. Give it the reasons, the open stages
          and the branch before it starts.
        </p>
      </header>

      <section className="agent-packet" aria-labelledby="agent-packet">
        <h2 id="agent-packet">The context of one item</h2>
        {items.isError ? (
          <p role="alert">We could not load your items. Load the page again.</p>
        ) : items.isPending ? (
          skeleton && (
            <div role="status" aria-label="Loading your items">
              <SkeletonLines widths={["60%", "80%", "45%"]} />
            </div>
          )
        ) : picked ? (
          <>
            <label className="k2" htmlFor="agent-item">
              Work item
            </label>
            <select
              id="agent-item"
              className="input select"
              value={picked.number}
              onChange={(event) => setParams({ item: event.target.value }, { replace: true })}
            >
              {rows.map((row) => (
                <option key={row.id} value={row.number}>
                  {row.key} {row.title}
                </option>
              ))}
            </select>
            <Packet key={picked.number} workspaceId={workspace.id} number={picked.number} />
          </>
        ) : (
          <p className="k2">
            No active work yet. <Link to={`/w/${workspace.id}`}>Start your first item</Link>, and
            its context shows here.
          </p>
        )}
      </section>

      <div className="agent-side">
        <section aria-labelledby="agent-today">
          <h2 id="agent-today">Use it today</h2>
          <ol className="agent-steps">
            <li>
              <p>Copy the context. On an item page, Ctrl or Cmd, Shift and C does the same.</p>
            </li>
            <li>
              <p>Paste it into your tool, then say what you want done.</p>
              <dl>
                {TOOLS.map((tool) => (
                  <div key={tool.name}>
                    <dt>{tool.name}</dt>
                    <dd className="k2">{tool.how}</dd>
                  </div>
                ))}
              </dl>
            </li>
          </ol>
        </section>

        <section className="agent-later" aria-labelledby="agent-later">
          <h2 id="agent-later">
            MCP server <span className="tag">Planned for v0.5</span>
          </h2>
          <p className="k2">
            You cannot connect it yet. These are the three tools it will have, so an agent can read
            and write a round without the copying.
          </p>
          <ul>
            {PLANNED.map((tool) => (
              <li key={tool.call}>
                <code className="tl-mono">
                  {tool.call}
                  <span className="k3">({tool.args})</span>
                </code>
                <p className="k2">{tool.text}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

function Packet({ workspaceId, number }: { workspaceId: string; number: number }) {
  const record = useRecord(workspaceId, number);
  const rounds = record.data?.iterations ?? [];
  const round = openRound(rounds) ?? latestRound(rounds);
  const [copied, setCopied] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  // The log belongs to a round, so it waits until the record says which one is open.
  const log = usePacketLog(workspaceId, number, round?.position ?? 1, round !== undefined);
  const packet =
    record.data && round && log.data
      ? buildPacket(record.data.item.key, record.data.item, round, log.data.items)
      : null;

  if (record.isError || log.isError) return <p role="alert">We could not load this item.</p>;

  async function copy() {
    if (!packet) return;
    window.clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(packet);
      setCopied("copied");
    } catch {
      setCopied("failed");
    }
    timer.current = window.setTimeout(() => setCopied("idle"), 2000);
  }

  return (
    <>
      {packet ? (
        <pre className="packet tl-mono" aria-label="Context to copy" tabIndex={0}>
          {packet}
        </pre>
      ) : (
        <div className="packet" role="status" aria-label="Loading the context">
          <SkeletonLines widths={["62%", "38%", "80%", "71%", "55%"]} />
        </div>
      )}
      <div className="agent-copy">
        <button
          type="button"
          className="btn btn-primary"
          aria-live="polite"
          disabled={!packet}
          onClick={copy}
        >
          {copyLabel(copied, false, COPY_LABEL)}
        </button>
        {packet && round && (
          <span className="k3">
            Round {round.position}, {ITERATION[round.type].label.toLowerCase()}. About{" "}
            {estimateTokens(packet)} tokens.
          </span>
        )}
      </div>
    </>
  );
}
