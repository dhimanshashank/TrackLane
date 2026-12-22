import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { ApiError } from "../../api/client";
import { ConnectionLost } from "../../components/ConnectionLost";
import { Message } from "../../components/Message";
import { NotFound } from "../../pages/NotFound";
import { useWorkspace } from "../shell/workspace-context";
import { Composer } from "./Composer";
import { Feed } from "./Feed";
import { GitPanel } from "./GitPanel";
import { writeErrorText } from "./errors";
import {
  isOpen,
  latestRound,
  openRound,
  parseItemNumber,
  selectRound,
  STATUS_LABEL,
} from "./helpers";
import { ItemHeader } from "./ItemHeader";
import { useRecord, useUpdateItem } from "./queries";
import { RoundsPipe } from "./RoundsPipe";
import { StagesPanel } from "./StagesPanel";
import { StartRoundPanel } from "./StartRoundPanel";

export function ItemPage() {
  const number = parseItemNumber(useParams().number);
  if (number === null) return <NotFound />;
  return <ItemScreen number={number} />;
}

function ItemScreen({ number }: { number: number }) {
  const workspace = useWorkspace();
  const record = useRecord(workspace.id, number);
  const update = useUpdateItem(workspace.id, number);
  const [params, setParams] = useSearchParams();
  const [starting, setStarting] = useState(false);

  if (record.isPending) return <Message>Loading</Message>;
  if (record.isError) {
    // The API answers 404 for an item that does not exist and for a workspace of someone else.
    if (record.error instanceof ApiError && record.error.status === 404) return <NotFound />;
    return <ConnectionLost text="We could not load this item." onRetry={() => record.refetch()} />;
  }

  const { item, iterations: rounds } = record.data;
  const key = `${workspace.key_prefix}-${item.number}`;
  const selected = selectRound(rounds, params.get("round"));
  const open = openRound(rounds);
  const last = latestRound(rounds);

  // The API creates round 1 together with the item, so this is a broken record, not a normal one.
  if (!selected || !last) {
    return <ConnectionLost text="This item has no rounds." onRetry={() => record.refetch()} />;
  }

  const stageNames = new Map(rounds.flatMap((round) => round.stages.map((s) => [s.id, s.name])));

  const selectRoundAt = (position: number) => {
    // The newest round is the default, so it needs no ?round= in the address.
    setParams(position === last.position ? {} : { round: String(position) }, { replace: true });
  };

  return (
    <div className="item-page">
      <nav aria-label="Breadcrumb" className="item-crumbs k3">
        <Link to={`/w/${workspace.id}`}>Active work</Link>
        <span aria-hidden="true">/</span>
        <span className="tl-mono">{key}</span>
      </nav>

      <div className="item-bar">
        <span className="tl-mono item-key">{key}</span>
        <span className="item-status" data-status={item.status}>
          {STATUS_LABEL[item.status]}
        </span>
        <span className="item-actions">
          {item.status !== "done" ? (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={update.isPending}
              onClick={() => update.mutate({ status: "done" })}
            >
              Mark done
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={update.isPending}
              onClick={() => update.mutate({ status: "in_progress" })}
            >
              Reopen
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary"
            aria-expanded={starting}
            onClick={() => setStarting((value) => !value)}
          >
            Start round {last.position + 1}
          </button>
        </span>
      </div>
      {update.isError && <p role="alert">{writeErrorText(update.error)}</p>}

      <div className="item-layout">
        <main className="item-main">
          <ItemHeader
            key={`${item.id}-${item.updated_at}`}
            workspaceId={workspace.id}
            item={item}
            roundCount={rounds.length}
          />

          {starting && (
            <StartRoundPanel
              workspaceId={workspace.id}
              number={number}
              last={last}
              onCancel={() => setStarting(false)}
              onStarted={() => {
                setStarting(false);
                // The new round is the newest, so drop ?round= to show it.
                setParams({}, { replace: true });
              }}
            />
          )}

          <RoundsPipe rounds={rounds} selected={selected} onSelect={selectRoundAt} />

          <section className="brief" aria-label={`Round ${selected.position} summary`}>
            <h2 className="k3">{isOpen(selected) ? "Now" : `Round ${selected.position}`}</h2>
            <p>{selected.summary ?? "No summary for this round yet."}</p>
          </section>

          <Feed
            key={selected.id}
            workspaceId={workspace.id}
            number={number}
            position={selected.position}
            stageNames={stageNames}
          />

          <Composer
            workspaceId={workspace.id}
            number={number}
            selected={selected}
            open={open}
            nextPosition={last.position + 1}
            onGoToRound={selectRoundAt}
            onStartRound={() => setStarting(true)}
          />
        </main>

        <aside className="item-inspector" aria-label="Round details">
          <StagesPanel
            key={selected.id}
            workspaceId={workspace.id}
            number={number}
            round={selected}
          />
          <GitPanel item={item} round={selected} />
        </aside>
      </div>
    </div>
  );
}
