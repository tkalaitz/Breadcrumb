import { applyEvent, type EditEvent, type Source } from "@breadcrumb/protocol";
import { ACTIVE_GAP_MS } from "./pacing";
import { PROMPT_THRESHOLDS } from "./prompts";
import { countWords } from "./util";
import type { SessionView } from "./views";

/** One edit in the replay, in writing order. */
export interface ReplayStep {
  event: EditEvent;
  /** The session it belongs to (its index in the views). */
  session: number;
  /** Active writing time when it happened, ms, on the same axis as the word-count chart. */
  x: number;
}

/** A passage of the draft at some point in the replay, with where it came from. `from` and `to` are offsets in that draft. */
export interface ReplayMark {
  from: number;
  to: number;
  src: Source;
  /** Steps since this text arrived: 0 for the current edit. */
  age: number;
}

/** How many of the latest insertions stay marked, so a reader sees the writing move, not only its last few letters. */
export const RECENT_STEPS = 24;

/**
 * The draft at every point of its history, rebuilt from the edit events. Only edits replay: a private session's events
 * aren't known, so a history with one can't be replayed (`replayable` is false).
 *
 * Position 0 is the empty draft before the first edit; position i is the draft after step i - 1.
 * Seeking keeps a copy of the draft every `every` steps, so any position is at most that many edits away.
 */
export class Replay {
  readonly steps: ReplayStep[];
  readonly replayable: boolean;
  /** Active writing time at the end, ms. */
  readonly totalX: number;
  private readonly every: number;
  private readonly checkpoints: string[] = [];
  private current = { at: 0, text: "" };

  constructor(views: readonly SessionView[]) {
    this.replayable = views.every((v) => !v.elided && !v.checkpoint);
    const steps: ReplayStep[] = [];
    let x = 0;
    for (const v of views) {
      let last = v.events[0]?.t ?? 0;
      for (const e of v.events) {
        const gap = e.t - last;
        if (gap < ACTIVE_GAP_MS) x += gap;
        last = e.t;
        steps.push({ event: e, session: v.index, x });
      }
    }
    this.steps = steps;
    this.totalX = x;
    // About 64 copies at most, and never fewer than 200 steps apart.
    this.every = Math.max(200, Math.ceil(steps.length / 64));
    if (!this.replayable) return;
    let text = "";
    for (let i = 0; i <= steps.length; i++) {
      if (i % this.every === 0) this.checkpoints.push(text);
      if (i < steps.length) text = applyEvent(text, steps[i]!.event);
    }
  }

  /** The number of positions: one before each step, and the finished draft. */
  get length(): number {
    return this.steps.length + 1;
  }

  /** The draft at a position. Moving forward from the last position asked for is incremental, so playing is cheap. */
  textAt(at: number): string {
    if (!this.replayable) throw new Error("This history has private sessions, so it can't be replayed.");
    const target = Math.max(0, Math.min(this.steps.length, Math.round(at)));
    let { at: from, text } = this.current;
    const base = Math.floor(target / this.every) * this.every;
    if (target < from || target - from > target - base) {
      from = base;
      text = this.checkpoints[base / this.every]!;
    }
    for (let i = from; i < target; i++) text = applyEvent(text, this.steps[i]!.event);
    this.current = { at: target, text };
    return text;
  }

  /** The position whose step is the last one at or before active time `x`. */
  positionAtX(x: number): number {
    let lo = 0;
    let hi = this.steps.length;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.steps[mid - 1]!.x <= x) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  /** The position just after the first step of each session. */
  sessionStarts(): number[] {
    const starts: number[] = [];
    this.steps.forEach((s, i) => {
      if (i === 0 || this.steps[i - 1]!.session !== s.session) starts.push(i + 1);
    });
    return starts;
  }

  /**
   * The big jumps in the draft: each edit that brought in many words at once from outside it (a paste or a block), as
   * the position just after it. The same size as a question about a paste or block, so the two agree.
   */
  spikes(minWords = PROMPT_THRESHOLDS.externalPasteWords): { at: number; words: number; src: Source }[] {
    const out: { at: number; words: number; src: Source }[] = [];
    this.steps.forEach(({ event: e }, i) => {
      if (e.src !== "paste-external" && e.src !== "block") return;
      const words = countWords(e.ins);
      if (words >= minWords) out.push({ at: i + 1, words, src: e.src });
    });
    return out;
  }

  /**
   * Text inserted by the last `RECENT_STEPS` steps before a position that is still in the draft there, followed
   * through the edits after it. Newest first; deleted text drops out.
   */
  recentMarks(at: number, recent = RECENT_STEPS): ReplayMark[] {
    const end = Math.max(0, Math.min(this.steps.length, Math.round(at)));
    const start = Math.max(0, end - recent);
    let marks: ReplayMark[] = [];
    for (let i = start; i < end; i++) {
      const e = this.steps[i]!.event;
      marks = marks.flatMap((m) => shift(m, e));
      if (e.ins.length) marks.push({ from: e.pos, to: e.pos + e.ins.length, src: e.src, age: end - 1 - i });
    }
    return marks.filter((m) => m.to > m.from).sort((a, b) => a.age - b.age);
  }
}

/** A mark after one more edit: the part the edit deleted is gone, and text inserted before it moves it along. */
export function shift(m: ReplayMark, e: EditEvent): ReplayMark[] {
  if (m.to <= e.pos) return [m];
  const delEnd = e.pos + e.del;
  const afterIns = e.pos + e.ins.length;
  // An offset at or after the edit: past the deletion it moves by the change in length, inside it it lands after the new text.
  const after = (p: number) => (p >= delEnd ? p - e.del + e.ins.length : afterIns);
  // The edit starts inside the mark: the part before it stays, the rest (if any survives) follows the new text.
  const parts = m.from < e.pos ? [{ ...m, to: e.pos }, { ...m, from: afterIns, to: after(m.to) }] : [{ ...m, from: after(m.from), to: after(m.to) }];
  return parts.filter((x) => x.to > x.from);
}
