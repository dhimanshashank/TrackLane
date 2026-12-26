import { useEffect, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router";
import { ApiError } from "../../api/client";
import { SkeletonCard, SkeletonLines } from "../../components/Skeleton";
import { ConnectionLost } from "../../components/ConnectionLost";
import { useDocumentTitle } from "../../lib/document-title";
import { ItemNotFound } from "../../pages/NotFound";
import { useWorkspace } from "../shell/workspace-context";
import { fetchStream } from "../../api/record";
import { Composer } from "./Composer";
import { Feed } from "./Feed";
import { GitPanel } from "./GitPanel";
import { writeErrorText } from "./errors";
import {
  ENTRY_KINDS,
  isOpen,
  latestRound,
  openRound,
  parseItemNumber,
  parseStreamFilter,
  type ShownFilter,
  selectRound,
  unfinishedStages,
} from "./helpers";
import { ItemHeader } from "./ItemHeader";
import { useRecord, useUpdateItem } from "./queries";
import { buildPacket } from "./packet";
import { RoundsPipe } from "./RoundsPipe";
import { StagesPanel } from "./StagesPanel";
import { StartRoundPanel } from "./StartRoundPanel";
import { useDraft } from "../../lib/drafts";
import { usePins } from "../../lib/pins";
import { useDelayed } from "../../lib/use-delayed";
import { Briefing } from "./Briefing";
import { DonePanel } from "./DonePanel";
import { COPY_LABEL, COPY_TIP, copyLabel, type CopyState } from "./copy-state";
import { McpPanel } from "./McpPanel";
import { StatusMenu } from "./StatusMenu";
import { isPlainKey } from "../../lib/shortcut";

export function ItemPage() {
  const number = parseItemNumber(useParams().number);
  if (number === null) return <ItemNotFound number={null} />;
  return <ItemScreen number={number} />;
}

function ItemScreen({ number }: { number: number }) {
  const workspace = useWorkspace();
  const record = useRecord(workspace.id, number);
  const update = useUpdateItem(workspace.id, number);
  const [params, setParams] = useSearchParams();
  const [starting, setStarting] = useState(false);
  const [copy, setCopy] = useState<CopyState>("idle");
  const [confirmingDone, setConfirmingDone] = useState(false);
  const [tab, setTab] = useState<"stages" | "mcp">("stages");
  // The newest copy function, for the keyboard shortcut below (it is made after the early returns).
  const copyRef = useRef<() => void>(() => {});
  const copyTimer = useRef<number | undefined>(undefined);
  const titleRef = useRef<HTMLHeadingElement>(null);

  const pins = usePins(workspace.id);
  const draft = useDraft(workspace.id, number);
  const showSkeleton = useDelayed(record.isPending);
  // A fast copy goes straight to "Copied".
  const copying = useDelayed(copy === "copying");
  const { refresh } = pins;

  useEffect(() => () => window.clearTimeout(copyTimer.current), []);

  // Cmd or Ctrl and Shift and C copies the packet, like the button.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === "c") {
        event.preventDefault();
        copyRef.current();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  // L goes to the composer, and 1 to 4 also pick the kind. A closed round has no composer.
  const { setKind } = draft;
  const setKindRef = useRef(setKind);
  setKindRef.current = setKind;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const kind = ENTRY_KINDS[["1", "2", "3", "4"].indexOf(event.key)];
      if ((!kind && event.key !== "l") || !isPlainKey(event)) return;
      const box = document.getElementById("composer-text");
      if (!box) return;
      event.preventDefault();
      if (kind) setKindRef.current(kind);
      box.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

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

  // The skeleton waits 200 ms (see useDelayed). Before that the page is only empty.
  if (record.isPending) return showSkeleton ? <ItemSkeleton /> : <div className="item-page" />;
  if (record.isError) {
    // The API answers 404 for an item that does not exist and for a workspace of someone else.
    if (record.error instanceof ApiError && record.error.status === 404)
      return <ItemNotFound number={number} />;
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
    if (copy === "copying") return;
    window.clearTimeout(copyTimer.current);
    setCopy("copying");
    try {
      const page = await fetchStream(workspace.id, number, selected.position, "log", undefined);
      await navigator.clipboard.writeText(buildPacket(key, item, selected, page.items));
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
    copyTimer.current = window.setTimeout(() => setCopy("idle"), 2000);
  };

  copyRef.current = () => void copyPacket();

  const show = parseStreamFilter(params.get("show"));
  const setShow = (filter: ShownFilter) => {
    const next = new URLSearchParams(params);
    if (filter === "all") next.delete("show");
    else next.set("show", filter);
    setParams(next, { replace: true });
  };

  const selectRoundAt = (position: number) => {
    // The newest round is the default, so it needs no ?round= in the address.
    // The filter belongs to a round, so it goes too.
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
          onChange={(status) => {
            // Done closes the round, and the API does not undo it: ask first.
            if (status === "done") setConfirmingDone(true);
            else update.mutate({ status });
          }}
        />
        <span className="item-actions">
          <button
            type="button"
            className="btn btn-secondary"
            aria-live="polite"
            data-busy={copying || undefined}
            data-tip={COPY_TIP}
            onClick={copyPacket}
          >
            {copyLabel(copy, copying, COPY_LABEL)}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            aria-pressed={pins.isPinned(item.number)}
            aria-disabled={(pins.full && !pins.isPinned(item.number)) || undefined}
            data-tip={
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

      {confirmingDone && (
        <DonePanel
          itemKey={key}
          openRound={open?.position}
          unfinished={open ? unfinishedStages(open).length : 0}
          pending={update.isPending}
          onCancel={() => setConfirmingDone(false)}
          onConfirm={() =>
            update.mutate({ status: "done" }, { onSuccess: () => setConfirmingDone(false) })
          }
        />
      )}

      <div className="item-layout">
        <div className="item-main">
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

          {/* Each key has its own prefix: the same key on two siblings makes React draw both twice. */}
          <Briefing
            key={`briefing-${selected.id}`}
            workspaceId={workspace.id}
            number={number}
            round={selected}
            onShow={() => setShow("key")}
          />

          <Feed
            key={`feed-${selected.id}`}
            workspaceId={workspace.id}
            number={number}
            round={selected}
            filter={show}
            onFilter={setShow}
            stageNames={stageNames}
            canWrite={isOpen(selected)}
            onAsk={(kind) => {
              draft.setKind(kind);
              document.getElementById("composer-text")?.focus();
            }}
          />

          <Composer
            workspaceId={workspace.id}
            number={number}
            selected={selected}
            open={open}
            nextPosition={last.position + 1}
            onGoToRound={selectRoundAt}
            onStartRound={() => setStarting(true)}
            draft={draft}
          />
        </div>

        <aside className="item-inspector" aria-label="Round details">
          <div className="inspector-tabs" role="tablist" aria-label="Inspector">
            {(
              [
                ["stages", "Stages & Git"],
                ["mcp", "MCP context"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                data-tip={id === "mcp" ? `The text that “${COPY_LABEL}” copies` : undefined}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </div>
          {tab === "stages" ? (
            <>
              <StagesPanel
                key={`stages-${selected.id}`}
                workspaceId={workspace.id}
                number={number}
                round={selected}
              />
              <GitPanel item={item} round={selected} />
            </>
          ) : (
            <McpPanel
              workspaceId={workspace.id}
              number={number}
              itemKey={key}
              item={item}
              round={selected}
              copy={copy}
              copying={copying}
              onCopy={() => void copyPacket()}
            />
          )}
        </aside>
      </div>
    </div>
  );
}

function ItemSkeleton() {
  return (
    <div className="item-page" role="status" aria-label="Loading the item">
      <span className="sk" style={{ width: 160 }} />
      <div className="item-layout">
        <div className="item-main">
          <span className="sk sk-title" style={{ width: "55%" }} />
          <div className="pipe" style={{ overflow: "hidden" }}>
            <SkeletonCard widths={["30%", "60%", "45%"]} />
            <SkeletonCard widths={["30%", "50%", "45%"]} />
          </div>
          <SkeletonCard widths={["15%", "70%"]} />
          <SkeletonLines widths={["90%", "75%", "82%"]} />
        </div>
        <div>
          <SkeletonCard widths={["50%", "80%", "65%", "72%"]} />
        </div>
      </div>
    </div>
  );
}
