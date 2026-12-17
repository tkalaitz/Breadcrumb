/**
 * Colouring the whole Doc by where its text came from. Pure functions, shared by painted.ts and its tests.
 *
 * The panel sends the tab's text and the pieces of it that weren't typed. The page sees only the lines Docs has
 * painted near the screen. To colour them, each painted line is found in the text: in the same letters-and-digits
 * form that pointing at a passage uses, so bullets, spacing and punctuation don't get in the way.
 */

export type DocSource = "paste-external" | "block" | "annotated" | "other";
export const DOC_SOURCES: readonly DocSource[] = ["paste-external", "block", "annotated", "other"];

export interface DocText {
  /** The text's letters and digits, lower-cased. */
  norm: string;
  /** For each letter of `norm`: 0 for typed, otherwise 1 + its index in DOC_SOURCES. */
  src: Uint8Array;
}

const WORD = /[\p{L}\p{N}]/u;

/** The text in normalized form, each letter with its source. Parts are offsets in `text`; text outside them was typed. */
export function docText(text: string, parts: readonly { from: number; to: number; source: string }[]): DocText {
  const at = new Uint8Array(text.length);
  for (const p of parts) {
    const code = DOC_SOURCES.indexOf(p.source as DocSource) + 1;
    if (code > 0) at.fill(code, Math.max(0, p.from), Math.min(text.length, p.to));
  }
  let norm = "";
  const src: number[] = [];
  let i = 0;
  for (const ch of text) {
    for (const low of ch.toLowerCase()) {
      if (WORD.test(low)) {
        norm += low;
        src.push(at[i]!);
      }
    }
    i += ch.length;
  }
  return { norm, src: Uint8Array.from(src) };
}

/** A painted line's letters and digits, lower-cased, each with its character index in the line. */
export function lineLetters(text: string): { norm: string; at: number[] } {
  let norm = "";
  const at: number[] = [];
  let i = 0;
  for (const ch of text) {
    for (const low of ch.toLowerCase()) {
      if (WORD.test(low)) {
        norm += low;
        at.push(i);
      }
    }
    i += ch.length;
  }
  return { norm, at };
}

/** How far ahead of the last line the next one may be, in letters: room for a few lines Docs didn't paint, or edits. */
const AHEAD = 4_000;
/** A line found anywhere in the text, rather than right after the last one, must be this long and appear only once. */
const ANCHOR = 12;

/**
 * Where each painted line starts in `doc.norm`, or -1 when it isn't in the text (a page number, a header, or text
 * written since the panel last read the Doc). Lines are in reading order. A line normally starts right where the last
 * one ended; a short line is taken only near there, since short words appear everywhere.
 */
export function alignLines(doc: DocText, lines: readonly string[]): number[] {
  const out: number[] = [];
  let cursor = -1;
  for (const line of lines) {
    let k = -1;
    if (line.length) {
      if (cursor >= 0) {
        if (doc.norm.startsWith(line, cursor)) k = cursor;
        else {
          const i = doc.norm.indexOf(line, cursor);
          if (i >= 0 && i - cursor <= AHEAD) k = i;
        }
      }
      if (k < 0 && line.length >= ANCHOR) {
        const i = doc.norm.indexOf(line);
        if (i >= 0 && doc.norm.indexOf(line, i + 1) < 0) k = i;
      }
    }
    out.push(k);
    if (k >= 0) cursor = k + line.length;
  }
  // A short line before the first one found (a title at the top of the screen, say) has nothing to follow: place it
  // just before the line after it instead, and never before the line above it.
  let next = -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i]!;
    if (out[i]! >= 0) {
      next = out[i]!;
      continue;
    }
    if (next < 0 || !line.length || line.length > next) continue;
    let floor = 0;
    for (let p = i - 1; p >= 0; p--) {
      if (out[p]! >= 0) {
        floor = out[p]! + lines[p]!.length;
        break;
      }
    }
    const k = doc.norm.lastIndexOf(line, next - line.length);
    if (k >= floor && next - (k + line.length) <= AHEAD) {
      out[i] = k;
      next = k;
    }
  }
  return out;
}

/** The pieces of one aligned line that weren't typed: letter ranges [a, b) within the line, with their source. */
export function untypedPieces(doc: DocText, start: number, length: number): { a: number; b: number; source: DocSource }[] {
  const out: { a: number; b: number; source: DocSource }[] = [];
  let j = 0;
  while (j < length) {
    const code = doc.src[start + j]!;
    let e = j + 1;
    while (e < length && doc.src[start + e] === code) e++;
    if (code > 0) out.push({ a: j, b: e, source: DOC_SOURCES[code - 1]! });
    j = e;
  }
  return out;
}
