export interface TextChange {
  pos: number;
  del: number;
  ins: string;
}

/**
 * The single contiguous change turning `before` into `after`.
 * `hint` (the text offset where the editor says the edit began) resolves ambiguity: typing "a" in front of
 * an existing "a" is recorded at the cursor, not one character later.
 */
export function diffText(before: string, after: string, hint?: number): TextChange | null {
  if (before === after) return null;
  const max = Math.min(before.length, after.length);
  const cap = hint === undefined ? max : Math.min(max, Math.max(0, hint));
  let p = 0;
  while (p < cap && before.charCodeAt(p) === after.charCodeAt(p)) p++;
  let s = 0;
  while (
    s < before.length - p &&
    s < after.length - p &&
    before.charCodeAt(before.length - 1 - s) === after.charCodeAt(after.length - 1 - s)
  ) {
    s++;
  }
  return { pos: p, del: before.length - p - s, ins: after.slice(p, after.length - s) };
}
