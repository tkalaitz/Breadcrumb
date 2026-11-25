import type { Annotation } from "@breadcrumb/protocol";
import { annotationLookup, type Cut, type Span } from "./authorship";
import { countWords, excerpt } from "./util";
import type { SessionView } from "./views";

/** Blocks smaller than this aren't listed: in imported histories, short multi-character inserts are routine. */
export const LEDGER_MIN_BLOCK_CHARS = 100;

export interface PasteEntry {
  seq: number;
  t: number;
  session: number;
  /** "block": a large insertion whose origin wasn't recorded (imported edit history). */
  src: "paste-internal" | "paste-external" | "block";
  chars: number;
  words: number;
  excerpt: string;
  annotation?: Annotation;
  /** Characters from this paste still present in the final text, wherever they were moved to. */
  surviving: number;
  /** Words from this paste still in the final text. Fewer than GONE_WORDS, and the paste counts as gone. */
  keptWords: number;
  /** When its text was deleted, if any was: the first and the last deletion, and in how many sessions. */
  cut?: { first: number; last: number; sessions: number };
  /**
   * For a paste that is gone: the paragraph the writer wrote in its place afterwards, if there is one. `at` is where
   * the paste was inside that paragraph.
   */
  place?: { from: number; to: number; at: number };
}

/** A paste with fewer words than this left counts as deleted or rewritten: a word or two is nothing to show. */
export const GONE_WORDS = 3;

export function isGone(entry: PasteEntry): boolean {
  return entry.keptWords < GONE_WORDS;
}

/** The paragraph around `at`, or null when it is empty. */
function paragraphAt(text: string, at: number): { from: number; to: number } | null {
  const from = text.lastIndexOf("\n", at - 1) + 1;
  const end = text.indexOf("\n", at);
  const to = end < 0 ? text.length : end;
  return text.slice(from, to).trim() ? { from, to } : null;
}

/**
 * What stands where a gone paste was: the paragraph at its remaining words, or else at its last cut. It counts only
 * when some of that paragraph was written in or after the session the paste started to be cut, so an older
 * neighbouring paragraph is never shown as its replacement.
 */
function placeOf(spans: readonly Span[], text: string, seq: number, kept: number, cut: Cut): { from: number; to: number; at: number } | null {
  const at = Math.min(kept > 0 ? (passageOf(spans, seq)?.from ?? cut.at) : cut.at, text.length);
  const para = paragraphAt(text, at);
  if (!para) return null;
  const since = Math.min(...cut.sessions);
  const rewritten = spans.some((s) => s.end > para.from && s.start < para.to && s.session >= since && s.seq !== seq);
  return rewritten ? { ...para, at: Math.max(para.from, Math.min(at, para.to)) } : null;
}

/** Pieces of one passage closer than this many characters count as one place when pointing at it. */
const JOIN_GAP = 200;

/**
 * Where the text from one edit stands now: the biggest cluster of its surviving characters, or null when none is
 * left. It follows the text through moves, and counts a move's own text too (for a "Moved" row).
 */
export function passageOf(spans: readonly Span[], seq: number): { from: number; to: number } | null {
  let best: { from: number; to: number; chars: number } | null = null;
  let current: { from: number; to: number; chars: number } | null = null;
  for (const s of spans) {
    if (s.seq !== seq && s.moved !== seq) continue;
    if (current && s.start - current.to <= JOIN_GAP) {
      current.to = s.end;
      current.chars += s.end - s.start;
    } else {
      current = { from: s.start, to: s.end, chars: s.end - s.start };
    }
    if (!best || current.chars > best.chars) best = current;
  }
  return best && { from: best.from, to: best.to };
}

/**
 * Every paste and large block, in time order, with how much of it is left. `context` (the resulting text and the
 * record of cuts) adds the word count left and, for a paste that is gone, when it was cut and what is in its place.
 */
export function pasteLedger(
  views: readonly SessionView[],
  spans: readonly Span[],
  annotations: readonly Annotation[] = [],
  context?: { text: string; cuts: ReadonlyMap<number, Cut> },
): PasteEntry[] {
  const annotationFor = annotationLookup(annotations);
  const surviving = new Map<number, number>();
  const pieces = new Map<number, string[]>();
  const add = (seq: number, s: Span) => {
    surviving.set(seq, (surviving.get(seq) ?? 0) + s.end - s.start);
    if (!context) return;
    const list = pieces.get(seq);
    if (list) list.push(context.text.slice(s.start, s.end));
    else pieces.set(seq, [context.text.slice(s.start, s.end)]);
  };
  for (const s of spans) {
    if (s.seq !== undefined) add(s.seq, s);
    if (s.moved !== undefined && s.moved !== s.seq) add(s.moved, s);
  }

  const entries: PasteEntry[] = [];
  for (const v of views) {
    for (const e of v.events) {
      const listed =
        e.src === "paste-internal" || e.src === "paste-external" || (e.src === "block" && e.ins.length >= LEDGER_MIN_BLOCK_CHARS);
      if (!listed) continue;
      const annotation = annotationFor(e.seq);
      const left = surviving.get(e.seq) ?? 0;
      // Without the text, any character left counts as enough to show.
      const keptWords = context ? countWords((pieces.get(e.seq) ?? []).join(" ")) : left > 0 ? GONE_WORDS : 0;
      const cut = context?.cuts.get(e.seq);
      const place = cut && context && keptWords < GONE_WORDS ? placeOf(spans, context.text, e.seq, keptWords, cut) : null;
      entries.push({
        seq: e.seq,
        t: e.t,
        session: v.index,
        src: e.src as PasteEntry["src"],
        chars: e.ins.length,
        words: countWords(e.ins),
        excerpt: excerpt(e.ins),
        ...(annotation ? { annotation } : {}),
        // A copy inside the draft keeps its origin too, so the count can pass the original size: cap it there.
        surviving: Math.min(e.ins.length, left),
        keptWords,
        ...(cut ? { cut: { first: cut.first, last: cut.last, sessions: cut.sessions.length } } : {}),
        ...(place ? { place } : {}),
      });
    }
  }
  return entries;
}
