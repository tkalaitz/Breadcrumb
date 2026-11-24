import type { Node as PMNode } from "@tiptap/pm/model";

/**
 * The plain-text projection of a rich document, which is what the event log records.
 * Textblocks are separated by "\n" and hard breaks become "\n". Formatting is ignored.
 * `posAt[i]` is the ProseMirror position of character i (for a block separator, the position
 * just before the block it introduces).
 */
export interface Projection {
  text: string;
  posAt: number[];
}

export function project(doc: PMNode): Projection {
  let text = "";
  const posAt: number[] = [];
  let first = true;
  doc.descendants((node, pos) => {
    if (node.isTextblock) {
      if (!first) {
        text += "\n";
        posAt.push(pos);
      }
      first = false;
      return true;
    }
    if (node.isText) {
      const t = node.text ?? "";
      for (let i = 0; i < t.length; i++) posAt.push(pos + i);
      text += t;
      return false;
    }
    if (node.type.name === "hardBreak") {
      text += "\n";
      posAt.push(pos);
      return false;
    }
    return true;
  });
  return { text, posAt };
}

/** Text offset of the first character at or after a document position. */
export function posToOffset(p: Projection, pos: number): number {
  let lo = 0;
  let hi = p.posAt.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (p.posAt[mid]! < pos) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Document range covering text offsets [from, to). */
export function offsetsToRange(p: Projection, from: number, to: number): { from: number; to: number } | null {
  if (from >= to || to > p.posAt.length) return null;
  return { from: p.posAt[from]!, to: p.posAt[to - 1]! + 1 };
}
