import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { countWords, type Replay as ReplayModel, type ReplayMark } from "@breadcrumb/analytics";
import type { Source } from "@breadcrumb/protocol";
import { formatDateTime, plural } from "./format";
import { TipHeading } from "./Tooltip";

/** Characters of draft shown before and after the writing point. */
const BEFORE = 420;
const AFTER = 220;
/** The whole history plays in about this long, however long the writing took, and never faster than real time. */
const PLAY_MS = 45_000;

/** How the replay marks recent text: the hues of the text-sources chart. */
type Tone = "typed" | "paste" | "block" | "other";

function toneOf(src: Source, reviewer: boolean): Tone {
  switch (src) {
    case "typed":
    case "dictation":
    case "ime":
    case "autocorrect":
      return "typed";
    case "paste-external":
      // Only the writer's view knows a paste was seen; a reviewer sees it as a block, as everywhere else.
      return reviewer ? "block" : "paste";
    case "block":
    case "burst":
      return "block";
    default:
      return "other";
  }
}

/** One line on what a step did, in the panel's words. */
function describeStep(src: Source, ins: string, del: number, reviewer: boolean): string {
  const words = countWords(ins);
  const amount = words > 1 ? plural(words, "word") : plural(ins.length, "character");
  const deleted = del ? `Deleted ${plural(del, "character")}` : "";
  if (!ins) return deleted || "No change to the text";
  const added = (() => {
    switch (src) {
      case "paste-external":
        return reviewer ? `Added ${amount} in one block` : `Pasted ${amount} from elsewhere`;
      case "block":
      case "burst":
        return `Added ${amount} in one block`;
      case "paste-internal":
        return `Moved ${amount} within the draft`;
      case "undo":
        return `Restored ${amount} with undo`;
      case "redo":
        return `Restored ${amount} with redo`;
      case "autocorrect":
      case "replace":
        return `Replaced text with ${amount}`;
      case "dictation":
        return `Dictated ${amount}`;
      case "ime":
        return `Entered ${amount} with an input method`;
      default:
        return `Typed ${amount}`;
    }
  })();
  return del ? `${added}, and deleted ${plural(del, "character")}` : added;
}

/** The part of the draft around `focus`, starting and ending on whole words. */
function windowAround(text: string, focus: number): { from: number; to: number } {
  let from = Math.max(0, focus - BEFORE);
  let to = Math.min(text.length, focus + AFTER);
  // Near either end, give the unused room to the other side.
  if (focus + AFTER > text.length) from = Math.max(0, text.length - BEFORE - AFTER);
  if (focus - BEFORE < 0) to = Math.min(text.length, BEFORE + AFTER);
  if (from > 0) {
    const space = text.slice(from, focus).search(/\s/);
    if (space >= 0) from += space + 1;
  }
  if (to < text.length) {
    const tail = text.slice(focus, to);
    const space = Math.max(tail.lastIndexOf(" "), tail.lastIndexOf("\n"));
    if (space > 0) to = focus + space;
  }
  return { from, to };
}

/** The window's text, cut at the marks and at the writing point. */
function pieces(text: string, from: number, to: number, marks: readonly ReplayMark[], caret: number, reviewer: boolean): ReactNode[] {
  const cuts = new Set([from, to, caret]);
  for (const m of marks) {
    if (m.to > from && m.from < to) {
      cuts.add(Math.max(from, m.from));
      cuts.add(Math.min(to, m.to));
    }
  }
  const points = [...cuts].filter((p) => p >= from && p <= to).sort((a, b) => a - b);
  const out: ReactNode[] = [];
  for (let i = 0; i < points.length; i++) {
    const at = points[i]!;
    if (at === caret) out.push(<span key={`c${at}`} className="replay-caret" aria-hidden="true" />);
    const next = points[i + 1];
    if (next === undefined || next === at) continue;
    const mark = marks.find((m) => m.from <= at && m.to > at);
    const chunk = text.slice(at, next);
    out.push(
      mark ? (
        <mark key={at} className={`replay-mark is-${toneOf(mark.src, reviewer)}${mark.age === 0 ? " is-latest" : ""}`}>
          {chunk}
        </mark>
      ) : (
        <span key={at}>{chunk}</span>
      ),
    );
  }
  return out;
}

interface Props {
  replay: ReplayModel;
  /** The position shown: 0 is the empty draft, `replay.length - 1` the draft as it is now. */
  at: number;
  onSeek: (at: number) => void;
  playing: boolean;
  onPlaying: (playing: boolean) => void;
  reviewer: boolean;
  /** When each session started, by index. */
  sessionStart: (index: number) => number;
  sessionCount: number;
}

/**
 * The draft played back edit by edit from the edit history, around the place being written. Recent text is marked in
 * the colours of the text-sources chart. The position also shows as a line on the word-count chart.
 */
export function ReplayCard({ replay, at, onSeek, playing, onPlaying, reviewer, sessionStart, sessionCount }: Props) {
  const last = replay.length - 1;
  const text = replay.textAt(at);
  const step = at > 0 ? replay.steps[at - 1]! : null;
  const marks = replay.recentMarks(at);
  const latest = marks.find((m) => m.age === 0);
  const caret = step ? (latest ? latest.to : Math.min(step.event.pos, text.length)) : 0;
  const { from, to } = windowAround(text, caret);

  const words = countWords(text);
  const where = step
    ? `Session ${step.session + 1} of ${sessionCount}, ${formatDateTime(step.event.t)}`
    : `Before the first edit, ${formatDateTime(sessionStart(0))}`;
  const what = step ? describeStep(step.event.src, step.event.ins, step.event.del, reviewer) : "The Doc is empty.";
  const status = `${where}. ${plural(words, "word")}. ${what}.`;

  // Playing moves along the writing-time axis, so long stretches of typing take longer than one big paste.
  const atRef = useRef(at);
  atRef.current = at;
  useEffect(() => {
    if (!playing) return;
    const speed = Math.max(1, replay.totalX / PLAY_MS);
    // From the end, play starts again from the empty draft.
    let pos = atRef.current >= last ? 0 : atRef.current;
    let x = pos > 0 ? replay.steps[pos - 1]!.x : 0;
    onSeek(pos);
    let before = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      x += (now - before) * speed;
      before = now;
      // Always at least one edit a frame, so a burst of edits at one moment still moves.
      pos = Math.min(last, Math.max(pos + 1, replay.positionAtX(x)));
      onSeek(pos);
      if (pos >= last) onPlaying(false);
      else frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
    // Restart only when play starts or the history changes: seeking pauses first.
  }, [playing, replay]);

  // Keep the writing point in view, a little below the middle of the box.
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    const caretEl = el?.querySelector<HTMLElement>(".replay-caret");
    if (!el) return;
    if (caretEl) el.scrollTop = Math.max(0, caretEl.offsetTop - el.clientHeight * 0.6);
    // Fade the top only when there's more draft above it.
    el.classList.toggle("is-cut", el.scrollTop > 0 || from > 0);
  });

  const pause = () => onPlaying(false);
  const seek = (to: number) => {
    pause();
    onSeek(Math.max(0, Math.min(last, to)));
  };

  return (
    <div className="card replay">
      <TipHeading
        className="card-title"
        label="About the replay"
        tip={[
          "The draft played back one edit at a time, rebuilt from the edit history of the Doc. Pauses of 2 minutes or more are skipped.",
          "The newest text is marked: mint for typed text, yellow for text that arrived in one edit. The line on the word-count chart shows the same moment.",
        ]}
      >
        Replay
      </TipHeading>
      <p className="replay-where small">
        <span>{where}</span>
        <span className="num">{plural(words, "word")}</span>
      </p>
      <div className="replay-text" ref={box} aria-hidden="true">
        {from > 0 && <span className="replay-elided">…</span>}
        {text.length ? pieces(text, from, to, marks, caret, reviewer) : <span className="replay-caret" />}
        {to < text.length && <span className="replay-elided">…</span>}
      </div>
      <p className="replay-what small" aria-hidden="true">
        {what}
      </p>
      <div className="replay-controls">
        <button type="button" className="button button-small" onClick={() => onPlaying(!playing)} aria-pressed={playing}>
          {playing ? "Pause" : at >= last ? "Play from the start" : "Play"}
        </button>
        <button type="button" className="button button-small button-quiet" onClick={() => seek(at - 1)} disabled={at <= 0} aria-label="Previous edit">
          ‹
        </button>
        <input
          type="range"
          className="replay-slider"
          min={0}
          max={last}
          step={1}
          value={at}
          onChange={(e) => seek(Number(e.target.value))}
          aria-label="Position in the edit history"
          aria-valuetext={status}
        />
        <button type="button" className="button button-small button-quiet" onClick={() => seek(at + 1)} disabled={at >= last} aria-label="Next edit">
          ›
        </button>
      </div>
    </div>
  );
}
