import { useEffect, useRef, useState } from "react";
import { CHAPTERS } from "./content";
import { FeedRow, Kind, StageRow } from "./parts";
import { RoundStrip } from "./RoundStrip";
import { CHAPTER, chapterAt, clock, LENGTH, sceneAt } from "./sample";

// The still picture before the walkthrough has played: the agent has just been blocked.
const STILL = 11.6;
const FRAME = 40;

const reducedMotion = () =>
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

// at: seconds. The timer adds the time that really passed, so a slow frame does not slow it down.
function usePlayer() {
  const [at, setAt] = useState(STILL);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      // A tab in the background gets few ticks. It continues where it was, it does not jump.
      const passed = Math.min(0.2, (now - last) / 1000);
      last = now;
      setAt((before) => Math.min(LENGTH, before + passed));
    }, FRAME);
    return () => window.clearInterval(timer);
  }, [playing]);

  const ended = at >= LENGTH;
  useEffect(() => {
    if (ended) setPlaying(false);
  }, [ended]);

  return { at, setAt, playing, setPlaying, ended };
}

export function Walkthrough() {
  const { at, setAt, playing, setPlaying, ended } = usePlayer();
  const root = useRef<HTMLDivElement>(null);
  // It starts by itself once, the first time it is on screen. After the visitor has used a
  // control, it never does.
  const touched = useRef(false);

  useEffect(() => {
    const node = root.current;
    if (!node || typeof IntersectionObserver === "undefined" || reducedMotion()) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const seen = entries[entries.length - 1]?.isIntersecting ?? false;
        if (seen && !touched.current) {
          touched.current = true;
          setAt(0);
          setPlaying(true);
        } else if (!seen) {
          setPlaying(false);
        }
      },
      { threshold: 0.4 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [setAt, setPlaying]);

  const scene = sceneAt(at);
  const chapter = chapterAt(at);

  function toChapter(index: number) {
    touched.current = true;
    // With reduced motion a chapter shows its last picture and does not run.
    const still = reducedMotion();
    setAt(index * CHAPTER + (still ? CHAPTER - 0.1 : 0));
    setPlaying(!still);
  }

  return (
    <div className="lp-reel" ref={root}>
      <div>
        {CHAPTERS.map(({ name, text }, index) => (
          <button
            key={name}
            type="button"
            className="lp-chapter"
            aria-current={index === chapter ? "step" : undefined}
            onClick={() => toChapter(index)}
          >
            <span
              className="lp-chapter-line"
              aria-hidden="true"
              style={{
                transform: `scaleX(${Math.max(0, Math.min(1, (at - index * CHAPTER) / CHAPTER))})`,
              }}
            />
            <b>{name}</b>
            <span>{text}</span>
          </button>
        ))}
      </div>
      <div className="lp-scene" role="group" aria-label="Walkthrough">
        <div className="lp-scene-head">
          <span className="tl-mono k3">TL-14</span>
          <span className="lp-strong">Export reports as PDF</span>
          <span className="k3">{scene.ended ? "Done" : "In progress"}</span>
        </div>
        <RoundStrip rounds={scene.rounds} selected={scene.rounds.length} />
        <div className="lp-scene-body">
          <div className="lp-scene-log">
            <div>
              {scene.rows.map((row) => (
                <FeedRow key={row.text} row={row} fresh />
              ))}
            </div>
            <div className="lp-box lp-line">
              {scene.line.kind && <Kind kind={scene.line.kind} />}
              <span className={`lp-line-${scene.line.tone}`}>{scene.line.text}</span>
            </div>
          </div>
          <ul>
            {scene.stages.map((stage) => (
              <StageRow key={stage.name} stage={stage} fresh />
            ))}
          </ul>
        </div>
        <div className="lp-controls">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              touched.current = true;
              if (!playing && ended) setAt(0);
              setPlaying(!playing);
            }}
          >
            {playing ? "Pause" : ended ? "Replay" : "Play"}
          </button>
          <input
            type="range"
            min={0}
            max={LENGTH}
            step={0.1}
            value={at}
            aria-label="Position in the walkthrough"
            aria-valuetext={`${clock(at)} of ${clock(LENGTH)}`}
            style={{ "--at": `${(at / LENGTH) * 100}%` } as React.CSSProperties}
            onChange={(event) => {
              touched.current = true;
              setPlaying(false);
              setAt(Number(event.target.value));
            }}
          />
          <span className="tl-mono k3">
            {clock(at)} / {clock(LENGTH)}
          </span>
        </div>
      </div>
    </div>
  );
}
