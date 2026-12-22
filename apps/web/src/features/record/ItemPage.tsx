import { useEffect, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router";
import { ApiError } from "../../api/client";
import { ConnectionLost } from "../../components/ConnectionLost";
import { useDocumentTitle } from "../../lib/document-title";
import { NotFound } from "../../pages/NotFound";
import { useWorkspace } from "../shell/workspace-context";
import { fetchStream } from "../../api/record";
import { Composer } from "./Composer";
import { Feed } from "./Feed";
import { GitPanel } from "./GitPanel";
import { writeErrorText } from "./errors";
import { isOpen, latestRound, openRound, parseItemNumber, selectRound } from "./helpers";
import { ItemHeader } from "./ItemHeader";
import { useRecord, useUpdateItem } from "./queries";
import { buildPacket } from "./packet";
import { RoundsPipe } from "./RoundsPipe";
import { StagesPanel } from "./StagesPanel";
import { StartRoundPanel } from "./StartRoundPanel";
import { usePins } from "../../lib/pins";
import { StatusMenu } from "./StatusMenu";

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
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  const copyTimer = useRef<number | undefined>(undefined);
  const titleRef = useRef<HTMLHeadingElement>(null);

  const pins = usePins(workspace.id);
  const { refresh } = pins;

  useEffect(() => () => window.clearTimeout(copyTimer.current), []);

  // A pin keeps the title and the round type of the day it was made. A visit renews them.
  const recordData = record.data;
  useEffect(() => {
    if (!recordData) return;
    const newest = latestRound(recordData.iterations);
    refresh({
      number: recordData.item.number,
      key: `${workspace.key_prefix}-${recordData.item.number}`,
      title: recordData.item.title,
      type: newest?.type ?? null,
    });
  }, [recordData, refresh, workspace.key_prefix]);
  useDocumentTitle(
    record.data ? `${workspace.key_prefix}-${number} ${record.data.item.title}` : undefined,
  );

  if (record.isPending) return <ItemSkeleton />;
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

  // The log comes from the server at the moment of the click, so the text is never old.
  const copyPacket = async () => {
    window.clearTimeout(copyTimer.current);
    try {
      const page = await fetchStream(workspace.id, number, selected.position, "log", undefined);
      await navigator.clipboard.writeText(buildPacket(key, item, selected, page.items));
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
    copyTimer.current = window.setTimeout(() => setCopy("idle"), 2000);
  };

  const selectRoundAt = (position: number) => {
    // The newest round is the default, so it needs no ?round= in the address.
    setParams(position === last.position ? {} : { round: String(position) }, { replace: true });
  };

  return (
    <div className="item-page">
      <div className="item-bar">
        <span className="tl-mono item-key">{key}</span>
        <StatusMenu
          status={item.status}
          openRound={open?.position}
          pending={update.isPending}
          onChange={(status) => update.mutate({ status })}
        />
        <span className="item-actions">
          <button
            type="button"
            className="btn btn-secondary"
            aria-live="polite"
            onClick={copyPacket}
          >
            {copy === "copied"
              ? "Copied"
              : copy === "failed"
                ? "Could not copy"
                : "Copy for Claude Code"}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            aria-pressed={pins.isPinned(item.number)}
            aria-disabled={(pins.full && !pins.isPinned(item.number)) || undefined}
            title={
              pins.full && !pins.isPinned(item.number)
                ? "Unpin an item first. The sidebar keeps five."
                : "Keep this item in the sidebar"
            }
            onClick={() => {
              if (pins.isPinned(item.number)) pins.unpin(item.number);
              else
                pins.pin({
                  number: item.number,
                  key,
                  title: item.title,
                  type: last.type,
                });
            }}
          >
            {pins.isPinned(item.number) ? "Pinned" : "Pin"}
          </button>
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
            titleRef={titleRef}
          />

          {starting && (
            <StartRoundPanel
              workspaceId={workspace.id}
              number={number}
              last={last}
              onCancel={() => setStarting(false)}
              onStarted={() => {
                setStarting(false);
                // The button that was pressed is gone, so the focus goes to the title.
                titleRef.current?.focus();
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

function ItemSkeleton() {
  return (
    <div className="item-page" role="status" aria-label="Loading the item">
      <div className="feed-skeleton" style={{ height: 32, width: "40%" }} />
      <div className="feed-skeleton" style={{ height: 96 }} />
      <div className="feed-skeleton" style={{ height: 64 }} />
      <div className="feed-skeleton" />
      <div className="feed-skeleton" />
    </div>
  );
}
