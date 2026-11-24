import type { EditEvent, Segment } from "./schema";

export class ReplayError extends Error {
  override name = "ReplayError";
}

function checkBounds(length: number, e: EditEvent): void {
  if (e.pos > length || e.pos + e.del > length) {
    throw new ReplayError(`Event ${e.seq} edits [${e.pos}, ${e.pos + e.del}) but the document has ${length} characters`);
  }
}

export function applyEvent(text: string, e: EditEvent): string {
  checkBounds(text.length, e);
  return text.slice(0, e.pos) + e.ins + text.slice(e.pos + e.del);
}

export function replay(events: readonly EditEvent[], start = ""): string {
  let text = start;
  for (const e of events) text = applyEvent(text, e);
  return text;
}

/**
 * A document where some characters may be hidden. Each cell is one UTF-16 code unit,
 * or null for a hidden character whose content was written in a private session.
 */
export type Cells = (string | null)[];

export function applyEventToCells(cells: Cells, e: EditEvent): Cells {
  checkBounds(cells.length, e);
  return cells.slice(0, e.pos).concat(e.ins.split(""), cells.slice(e.pos + e.del));
}

export function segmentsToCells(segments: readonly Segment[]): Cells {
  const cells: Cells = [];
  for (const s of segments) {
    if ("text" in s) for (const ch of s.text.split("")) cells.push(ch);
    else for (let i = 0; i < s.hidden; i++) cells.push(null);
  }
  return cells;
}

export function segmentsLength(segments: readonly Segment[]): number {
  return segments.reduce((n, s) => n + ("text" in s ? s.text.length : s.hidden), 0);
}

/** The full text if every cell is known, otherwise null. */
export function knownText(cells: Cells): string | null {
  return cells.includes(null) ? null : cells.join("");
}

export function countChanges(events: readonly EditEvent[]): { added: number; deleted: number } {
  let added = 0;
  let deleted = 0;
  for (const e of events) {
    added += e.ins.length;
    deleted += e.del;
  }
  return { added, deleted };
}
