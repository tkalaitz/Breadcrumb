import {
  applyEventToCells,
  knownText,
  segmentsToCells,
  type Annotation,
  type Cells,
  type EditEvent,
  type Source,
} from "@breadcrumb/protocol";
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
  /** Annotation id, when the writer annotated the originating edit. */
  ann?: string;
}

type Origin = Omit<Span, "start" | "end">;

const TRACED: ReadonlySet<Source> = new Set(["paste-internal", "paste-external", "dictation", "burst", "block"]);

function sameOrigin(a: Origin, b: Origin): boolean {
  return a.src === b.src && a.session === b.session && a.seq === b.seq && a.ann === b.ann;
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
}

/** Replays the history, tracking where every character of the resulting text came from. */
export function buildAuthorship(views: readonly SessionView[], annotations: readonly Annotation[] = []): Authorship {
  // Fast path: with no private checkpoints, every character is known, so plain string edits suffice.
  // (Per-character arrays cost a full copy per edit, which is slow for long documents with long histories.)
  if (!views.some((v) => v.checkpoint)) {
    const annotationFor = annotationLookup(annotations);
    let spans: Span[] = [];
    let text = "";
    for (const v of views) {
      for (const e of v.events) {
        if (e.pos > text.length || e.pos + e.del > text.length) throw new RangeError(`Event ${e.seq} is outside the text`);
        text = text.slice(0, e.pos) + e.ins + text.slice(e.pos + e.del);
        spans = applyEventToSpans(spans, e, v.index, annotationFor(e.seq)?.id);
      }
    }
    return { spans, text };
  }

  const annotationFor = annotationLookup(annotations);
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
      cells = next;
    }
    for (const e of v.events) {
      cells = applyEventToCells(cells, e);
      spans = applyEventToSpans(spans, e, v.index, annotationFor(e.seq)?.id);
    }
  }
  return { spans, text: knownText(cells) ?? cells.map((c) => c ?? "•").join("") };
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
