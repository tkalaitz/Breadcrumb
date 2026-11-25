import type { ReactNode } from "react";
import { ACTIVE_GAP_MS, countWords, type Analysis } from "@breadcrumb/analytics";
import { formatDuration, formatNumber } from "./format";

const W = 320;
const H = 120;
/** Room above the plot for the label on the biggest jump. */
const TOP = 18;
/** A single edit this many words or more is a jump worth labelling. */
const JUMP_WORDS = 40;

interface Point {
  /** Active writing time so far, ms. */
  x: number;
  /** Length of the draft, characters. */
  y: number;
}

/**
 * Word count over time: the draft's length in words against active writing time (pauses of 2 minutes or more left out, as in
 * "active time"). Typing increases the count slowly, text that arrived in one edit increases it at one point, and deleted text decreases it. New sessions are
 * marked on the line. The biggest jump is labelled with what it was.
 */
export function DraftGrowth({ analysis, reviewer, extra }: { analysis: Analysis; reviewer: boolean; extra?: ReactNode }) {
  const { views, text, ledger } = analysis;
  const finalChars = text.length;
  const wordsPerChar = finalChars ? countWords(text) / finalChars : 0;

  // Replay lengths (not text): cheap even for long histories.
  const points: Point[] = [{ x: 0, y: 0 }];
  const sessionStarts: { x: number; index: number }[] = [];
  const atSeq = new Map<number, Point>();
  let x = 0;
  let y = 0;
  for (const v of views) {
    sessionStarts.push({ x, index: v.index });
    if (!v.events.length) {
      // A private session: only its totals are known, so it's a step.
      y = Math.max(0, y + v.added - v.deleted);
      points.push({ x, y });
      continue;
    }
    let last = v.events[0]!.t;
    for (const e of v.events) {
      const gap = e.t - last;
      if (gap < ACTIVE_GAP_MS) x += gap;
      last = e.t;
      const before = y;
      y = Math.max(0, y + e.ins.length - e.del);
      // Keep both ends of a jump, so text that arrived in one edit shows as one vertical step.
      if (Math.abs(y - before) * wordsPerChar >= JUMP_WORDS) points.push({ x, y: before });
      points.push({ x, y });
      atSeq.set(e.seq, { x, y });
    }
  }

  const maxX = Math.max(1, x);
  const maxY = Math.max(1, ...points.map((p) => p.y));
  const px = (p: Point) => (p.x / maxX) * W;
  const py = (p: Point) => TOP + H - (p.y / maxY) * H;

  // Thin the line for long histories: keep a point when it moved at least half a pixel either way.
  const kept: Point[] = [];
  for (const p of points) {
    const prev = kept[kept.length - 1];
    if (!prev || Math.abs(px(p) - px(prev)) >= 0.5 || Math.abs(py(p) - py(prev)) >= 0.5) kept.push(p);
  }
  const lastPoint = points[points.length - 1]!;
  if (kept[kept.length - 1] !== lastPoint) kept.push(lastPoint);
  const d = kept.map((p, i) => `${i ? "L" : "M"}${px(p).toFixed(1)},${py(p).toFixed(1)}`).join(" ");

  // The biggest single arrival, labelled at the top of its step.
  const biggest = ledger.filter((e) => (e.src === "paste-external" || e.src === "block") && e.words >= JUMP_WORDS).sort((a, b) => b.chars - a.chars)[0];
  const mark = biggest && atSeq.get(biggest.seq);
  const markLabel = biggest ? `+${formatNumber(biggest.words)} words ${biggest.src === "paste-external" && !reviewer ? "pasted" : "at once"}` : "";

  const words = (chars: number) => Math.round(chars * wordsPerChar);
  const finalWords = words(finalChars);
  const label =
    `The draft grew to ${formatNumber(finalWords)} words over ${formatDuration(x)} of active writing, in ${views.length} sessions.` +
    (biggest ? ` The biggest jump: ${markLabel.slice(1)}, in session ${biggest.session + 1}.` : "");

  return (
    <figure className="growth">
      <svg viewBox={`0 0 ${W} ${TOP + H + 2}`} role="img" aria-label={label}>
        <line x1={0} x2={W} y1={TOP} y2={TOP} className="growth-grid" />
        <line x1={0} x2={W} y1={TOP + H / 2} y2={TOP + H / 2} className="growth-grid" />
        {sessionStarts.slice(1).map((s) => (
          <line key={s.index} x1={(s.x / maxX) * W} x2={(s.x / maxX) * W} y1={TOP} y2={TOP + H} className="growth-session" />
        ))}
        <line x1={0} x2={W} y1={TOP + H} y2={TOP + H} className="growth-base" />
        <path d={d} className="growth-line" />
        {mark && (
          <>
            <circle cx={px(mark)} cy={py(mark)} r={3} className="growth-mark" />
            <text
              x={Math.min(Math.max(px(mark), 60), W - 60)}
              y={Math.max(11, py(mark) - 8)}
              textAnchor="middle"
              className="growth-label"
            >
              {markLabel}
            </text>
          </>
        )}
      </svg>
      {/* Each session's number under its stretch of the line, where there is room. */}
      <div className="growth-sessions" aria-hidden="true">
        {sessionStarts.map((s, i) => {
          const next = sessionStarts[i + 1]?.x ?? maxX;
          return (next - s.x) / maxX >= 0.06 ? (
            <span key={s.index} style={{ left: `${(((s.x + next) / 2) / maxX) * 100}%` }}>
              {s.index + 1}
            </span>
          ) : null;
        })}
      </div>
      <figcaption className="growth-key">
        <span>Words in the draft, up to {formatNumber(words(maxY))}</span>
        <span>Sessions 1–{views.length}, {formatDuration(x)} of active writing</span>
        {extra && <span>{extra}</span>}
      </figcaption>
    </figure>
  );
}
