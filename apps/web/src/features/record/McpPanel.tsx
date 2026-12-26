import { SkeletonLines } from "../../components/Skeleton";
import type { RecordItem, Round } from "../../api/record";
import { copyLabel, type CopyState } from "./copy-state";
import { buildPacket } from "./packet";
import { estimateTokens } from "./helpers";
import { usePacketLog } from "./queries";

type Props = {
  workspaceId: string;
  number: number;
  itemKey: string;
  item: RecordItem;
  round: Round;
  copy: CopyState;
  copying: boolean;
  onCopy: () => void;
};

// What an agent would read. Agents cannot read it themselves before v0.5, so the person pastes it.
export function McpPanel({
  workspaceId,
  number,
  itemKey,
  item,
  round,
  copy,
  copying,
  onCopy,
}: Props) {
  const log = usePacketLog(workspaceId, number, round.position);
  const packet = log.data ? buildPacket(itemKey, item, round, log.data.items) : null;

  return (
    <section className="inspector-section" aria-label="MCP context">
      <header className="inspector-head">
        <h2>What an agent reads</h2>
        {packet && <span className="k3">about {estimateTokens(packet)} tokens</span>}
      </header>
      <p className="k3 inspector-pad">
        Copy this and paste it into Claude Code, Cursor or Antigravity. From v0.5 they can read it
        themselves over MCP.
      </p>
      {log.isError && (
        <p role="alert" className="inspector-pad">
          We could not load the packet.
        </p>
      )}
      {packet ? (
        <pre className="packet tl-mono">{packet}</pre>
      ) : (
        !log.isError && (
          <div className="inspector-pad" role="status" aria-label="Loading the packet">
            <SkeletonLines widths={["70%", "88%", "54%", "80%"]} />
          </div>
        )
      )}
      <div className="inspector-pad">
        <button
          type="button"
          className="btn btn-secondary"
          aria-live="polite"
          data-busy={copying || undefined}
          onClick={onCopy}
        >
          {copyLabel(copy, copying, "Copy")}
        </button>
        <span className="k3 packet-key">{shortcut()}</span>
      </div>
    </section>
  );
}

function shortcut() {
  return /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘⇧C" : "Ctrl Shift C";
}
