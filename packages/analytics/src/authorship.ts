import {
  applyEventToCells,
  knownText,
  segmentsToCells,
  type Annotation,
  type Cells,
  type EditEvent,
  type Source,
} from "@breadcrumb/protocol";
import { ACTIVE_GAP_MS } from "./pacing";
import { TimeLog, type TimeSpent } from "./timeSpent";
import type { SessionView } from "./views";

/** Where a run of characters in the current text came from. `private` = written in a private session. */
export type SpanSource = Exclude<Source, "delete" | "format"> | "private";

export interface Span {
  start: number;
  end: number;
  src: SpanSource;
  session: number;
  /** Originating event, kept for sources worth tracing individually (pastes, dictation, bursts). */
  seq?: number;
  /**
   * The move ("paste-internal" event) that last carried this text to where it is now. Moved text keeps the `src` and
   * `seq` of its first arrival, so a block that was cut and pasted elsewhere still counts as that block.
   */
  moved?: number;
  /** Annotation id, when the writer annotated the originating edit. */
  ann?: string;
}

type Origin = Omit<Span, "start" | "end">;

const TRACED: ReadonlySet<Source> = new Set(["paste-internal", "paste-external", "dictation", "burst", "block"]);

function sameOrigin(a: Origin, b: Origin): boolean {
  return a.src === b.src && a.session === b.session && a.seq === b.seq && a.moved === b.moved && a.ann === b.ann;
}

function normalize(spans: Span[]): Span[] {
  const sorted = spans.filter((s) => s.end > s.start).sort((a, b) => a.start - b.start);
  const out: Span[] = [];
  for (const s of sorted) {
    const last = out[out.length - 1];
    if (last && last.end === s.start && sameOrigin(last, s)) last.end = s.end;
    else out.push({ ...s });
  }
  return out;
}

export function deleteFromSpans(spans: readonly Span[], pos: number, len: number): Span[] {
  if (len === 0) return [...spans];
  const end = pos + len;
  const out: Span[] = [];
  for (const s of spans) {
    if (s.end <= pos) out.push(s);
    else if (s.start >= end) out.push({ ...s, start: s.start - len, end: s.end - len });
    else {
      if (s.start < pos) out.push({ ...s, end: pos });
      if (s.end > end) out.push({ ...s, start: pos, end: s.end - len });
    }
  }
  return normalize(out);
}

export function insertIntoSpans(spans: readonly Span[], pos: number, len: number, origin: Origin): Span[] {
  if (len === 0) return [...spans];
  const out: Span[] = [];
  for (const s of spans) {
    if (s.end <= pos) out.push(s);
    else if (s.start >= pos) out.push({ ...s, start: s.start + len, end: s.end + len });
    else {
      out.push({ ...s, end: pos });
      out.push({ ...s, start: pos + len, end: s.end + len });
    }
  }
  out.push({ start: pos, end: pos + len, ...origin });
  return normalize(out);
}

/** Text shorter than this is too common to tell where it was moved from. */
const MOVE_MIN_CHARS = 12;
/** How many recent deletions to remember as possible cuts. */
const RECENT_CUTS = 20;

/** The spans of [from, to), shifted to start at 0. */
function sliceSpans(spans: readonly Span[], from: number, to: number): Span[] {
  const out: Span[] = [];
  for (const s of spans) {
    if (s.end <= from || s.start >= to) continue;
    out.push({ ...s, start: Math.max(s.start, from) - from, end: Math.min(s.end, to) - from });
  }
  return out;
}

/** Inserts text whose characters bring their own origins: `pieces` cover [0, len) exactly. */
function insertPieces(spans: readonly Span[], pos: number, len: number, pieces: readonly Span[]): Span[] {
  const out: Span[] = [];
  for (const s of spans) {
    if (s.end <= pos) out.push(s);
    else if (s.start >= pos) out.push({ ...s, start: s.start + len, end: s.end + len });
    else {
      out.push({ ...s, end: pos });
      out.push({ ...s, start: pos + len, end: s.end + len });
    }
  }
  for (const p of pieces) out.push({ ...p, start: p.start + pos, end: p.end + pos });
  return normalize(out);
}

/**
 * Follows text that moves. Remembers recent deletions with their origins; when text is pasted from inside the draft,
 * finds it in a recent cut (newest first) or, for a copy, in the text as it stands, and hands back where each of its
 * characters first came from.
 */
class Moves {
  private cuts: { text: string; spans: Span[] }[] = [];

  cut(text: string, spans: readonly Span[], pos: number, len: number): void {
    if (len < MOVE_MIN_CHARS) return;
    this.cuts.push({ text: text.slice(pos, pos + len), spans: sliceSpans(spans, pos, pos + len) });
    if (this.cuts.length > RECENT_CUTS) this.cuts.shift();
  }

  origins(ins: string, text: string, spans: readonly Span[]): Span[] | null {
    if (ins.length < MOVE_MIN_CHARS) return null;
    for (let i = this.cuts.length - 1; i >= 0; i--) {
      const c = this.cuts[i]!;
      const at = c.text.indexOf(ins);
      if (at >= 0) return covers(sliceSpans(c.spans, at, at + ins.length), ins.length);
    }
    const at = text.indexOf(ins);
    return at >= 0 ? covers(sliceSpans(spans, at, at + ins.length), ins.length) : null;
  }
}

/** Origins are only trusted when they account for every character, so the spans keep covering the text exactly. */
function covers(pieces: Span[], len: number): Span[] | null {
  return pieces.reduce((n, p) => n + p.end - p.start, 0) === len ? pieces : null;
}

/**
 * One edit, applied to the spans. `text` is the text before the edit. A paste from inside the draft keeps the origin
 * of the text it moved or copied; anything else gets the edit's own origin.
 */
function stepSpans(spans: readonly Span[], text: string, e: EditEvent, session: number, ann: string | undefined, moves: Moves): Span[] {
  if (e.del >= MOVE_MIN_CHARS) moves.cut(text, spans, e.pos, e.del);
  const out = deleteFromSpans(spans, e.pos, e.del);
  if (e.src === "paste-internal" && e.ins.length) {
    const pieces = moves.origins(e.ins, text.slice(0, e.pos) + text.slice(e.pos + e.del), out);
    if (pieces) return insertPieces(out, e.pos, e.ins.length, pieces.map((p) => ({ ...p, moved: e.seq, ...(ann ? { ann } : {}) })));
  }
  if (!e.ins.length) return out;
  const src: SpanSource = e.src === "delete" || e.src === "format" ? "typed" : e.src;
  const origin: Origin = { src, session };
  if (TRACED.has(e.src)) origin.seq = e.seq;
  if (ann) origin.ann = ann;
  return insertIntoSpans(out, e.pos, e.ins.length, origin);
}

export function applyEventToSpans(spans: readonly Span[], e: EditEvent, session: number, ann?: string): Span[] {
  let out = deleteFromSpans(spans, e.pos, e.del);
  if (e.ins.length) {
    const src: SpanSource = e.src === "delete" || e.src === "format" ? "typed" : e.src;
    const origin: Origin = { src, session };
    if (TRACED.has(e.src)) origin.seq = e.seq;
    if (ann) origin.ann = ann;
    out = insertIntoSpans(out, e.pos, e.ins.length, origin);
  }
  return out;
}

export function annotationLookup(annotations: readonly Annotation[]): (seq: number) => Annotation | undefined {
  return (seq) => annotations.find((a) => seq >= a.seqs[0] && seq <= a.seqs[1]);
}

export interface Authorship {
  spans: Span[];
  /** The resulting text. Hidden characters (only possible mid-history) are shown as "•". */
  text: string;
  /** For each traced edit (a paste, a block) whose text was later cut: when, and where in the resulting text. */
  cuts: Map<number, Cut>;
  /** Where the writing time went: per character of the resulting text, and on text since deleted. */
  timeSpent: TimeSpent;
}

/** An edit's writing time: the pause before it, within its session, when that pause is shorter than 2 minutes. */
function editMs(events: readonly EditEvent[], i: number): number {
  if (i === 0) return 0;
  const gap = events[i]!.t - events[i - 1]!.t;
  return gap < ACTIVE_GAP_MS ? gap : 0;
}

/** When text from one traced edit was deleted, and where its last cut falls in the resulting text. */
export interface Cut {
  /** Time of the first and the last deletion that took some of its text. */
  first: number;
  last: number;
  /** The sessions those deletions happened in. */
  sessions: number[];
  /** The place of the last cut, carried forward through every later edit to the resulting text. */
  at: number;
}

/**
 * Records which traced edits lose text to a deletion, and keeps each cut's place current as the text changes.
 * Call `before` with each event and the spans as they are before it.
 */
class CutLog {
  readonly cuts = new Map<number, Cut>();

  before(spans: readonly Span[], e: EditEvent, session: number): void {
    // Carry every earlier cut's place through this edit: a deletion pulls it back, an insertion before it pushes it on.
    for (const c of this.cuts.values()) {
      if (c.at > e.pos) c.at = Math.max(e.pos, c.at - e.del);
      if (c.at > e.pos) c.at += e.ins.length;
    }
    if (!e.del) return;
    const end = e.pos + e.del;
    // Spans are sorted: find the first that reaches past the deletion's start.
    let lo = 0;
    let hi = spans.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (spans[mid]!.end <= e.pos) lo = mid + 1;
      else hi = mid;
    }
    for (let i = lo; i < spans.length && spans[i]!.start < end; i++) {
      const seq = spans[i]!.seq;
      if (seq === undefined) continue;
      const c = this.cuts.get(seq);
      if (!c) this.cuts.set(seq, { first: e.t, last: e.t, sessions: [session], at: e.pos });
      else {
        c.last = e.t;
        c.at = e.pos;
        if (!c.sessions.includes(session)) c.sessions.push(session);
      }
    }
  }
}

/** Replays the history, tracking where every character of the resulting text came from. */
export function buildAuthorship(views: readonly SessionView[], annotations: readonly Annotation[] = []): Authorship {
  // Fast path: with no private checkpoints, every character is known, so plain string edits suffice.
  // (Per-character arrays cost a full copy per edit, which is slow for long documents with long histories.)
  if (!views.some((v) => v.checkpoint)) {
    const annotationFor = annotationLookup(annotations);
    const moves = new Moves();
    const log = new CutLog();
    const time = new TimeLog();
    let spans: Span[] = [];
    let text = "";
    for (const v of views) {
      v.events.forEach((e, i) => {
        if (e.pos > text.length || e.pos + e.del > text.length) throw new RangeError(`Event ${e.seq} is outside the text`);
        log.before(spans, e, v.index);
        time.apply(e.pos, e.del, e.ins.length, editMs(v.events, i), { deletedText: text.slice(e.pos, e.pos + e.del), ins: e.ins, src: e.src });
        spans = stepSpans(spans, text, e, v.index, annotationFor(e.seq)?.id, moves);
        text = text.slice(0, e.pos) + e.ins + text.slice(e.pos + e.del);
      });
    }
    return { spans, text, cuts: log.cuts, timeSpent: time.result() };
  }

  const annotationFor = annotationLookup(annotations);
  const moves = new Moves();
  const log = new CutLog();
  const time = new TimeLog();
  let spans: Span[] = [];
  let cells: Cells = [];
  let lastPrivate: number | null = null;

  for (const v of views) {
    if (v.elided) {
      lastPrivate = v.index;
      continue;
    }
    if (v.checkpoint) {
      // What changed during the private gap: the stretch between the common prefix and suffix.
      const next = segmentsToCells(v.checkpoint);
      let p = 0;
      while (p < cells.length && p < next.length && cells[p] !== null && cells[p] === next[p]) p++;
      let s = 0;
      while (
        s < cells.length - p &&
        s < next.length - p &&
        cells[cells.length - 1 - s] !== null &&
        cells[cells.length - 1 - s] === next[next.length - 1 - s]
      ) {
        s++;
      }
      spans = deleteFromSpans(spans, p, cells.length - p - s);
      spans = insertIntoSpans(spans, p, next.length - p - s, { src: "private", session: lastPrivate ?? v.index - 1 });
      // Time spent in private sessions isn't known.
      time.apply(p, cells.length - p - s, next.length - p - s, 0);
      cells = next;
    }
    v.events.forEach((e, i) => {
      // Unknown (private) characters can't match moved text, so they stand in as a character that never occurs.
      const text = e.del >= MOVE_MIN_CHARS || e.src === "paste-internal" ? cells.map((c) => c ?? "\u0000").join("") : "";
      log.before(spans, e, v.index);
      time.apply(e.pos, e.del, e.ins.length, editMs(v.events, i), {
        ...(e.del >= MOVE_MIN_CHARS ? { deletedText: text.slice(e.pos, e.pos + e.del) } : {}),
        ins: e.ins,
        src: e.src,
      });
      spans = stepSpans(spans, text, e, v.index, annotationFor(e.seq)?.id, moves);
      cells = applyEventToCells(cells, e);
    });
  }
  return { spans, text: knownText(cells) ?? cells.map((c) => c ?? "•").join(""), cuts: log.cuts, timeSpent: time.result() };
}

export interface Composition {
  total: number;
  /** Characters of the text by origin, excluding annotated spans. */
  bySource: Partial<Record<SpanSource, number>>;
  /** Characters the writer annotated (quotations, notes, assistive tools, ...). */
  annotated: number;
}

export function composition(spans: readonly Span[]): Composition {
  const result: Composition = { total: 0, bySource: {}, annotated: 0 };
  for (const s of spans) {
    const len = s.end - s.start;
    result.total += len;
    if (s.ann) result.annotated += len;
    else result.bySource[s.src] = (result.bySource[s.src] ?? 0) + len;
  }
  return result;
}
