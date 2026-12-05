/**
 * Finds a passage in the text Docs has drawn. Both are in normal form (letters and digits only, lower-cased). The
 * drawn text can hold things that aren't in the passage: a page's footer, header and number at a page break, list
 * numbers, footnote marks. So after the first match, the search picks up the rest of the passage after (and before)
 * each such interruption, and the passage is shown as several pieces instead of stopping at the first one.
 */

/** A piece of the match: drawn[a, b) is the same text as passage[wi, wj). */
export interface Segment {
  a: number;
  b: number;
  wi: number;
  wj: number;
}

/** Snippet lengths for the first match, long first. A table or list that Docs draws in another order still has a line that matches. */
const KEYS = [48, 24];
/** Letters to look for when picking up the passage again after an interruption: enough to be unlikely by chance. */
const RESUME_KEY = 16;
/** The most drawn letters an interruption can hold (a footer, a header and a page number). */
const MAX_GAP = 400;
/** Passage letters that can be missing at an interruption (a letter Docs draws differently, say). */
const MAX_SKIP = 3;

export function matchPassage(drawn: string, want: string): Segment[] | null {
  const first = firstMatch(drawn, want);
  if (!first) return null;
  const segments = [first];
  for (let cur = first; cur.wj < want.length; ) {
    const next = resumeAfter(drawn, want, cur);
    if (!next) break;
    segments.push(next);
    cur = next;
  }
  for (let cur = first; cur.wi > 0; ) {
    const prev = resumeBefore(drawn, want, cur);
    if (!prev) break;
    segments.unshift(prev);
    cur = prev;
  }
  return segments;
}

/** Snippets from several places in the passage, then extended both ways as far as the drawn text agrees. */
function firstMatch(drawn: string, want: string): Segment | null {
  if (want.length < 4) return null;
  for (const size of KEYS) {
    const len = Math.min(size, want.length);
    const last = want.length - len;
    const step = Math.max(len, Math.ceil(last / 6));
    for (let s = 0; ; s = Math.min(last, s + step)) {
      const hit = drawn.indexOf(want.slice(s, s + len));
      if (hit >= 0) return extend(drawn, want, { a: hit, b: hit + len, wi: s, wj: s + len });
      if (s >= last) break;
    }
    if (len === want.length) break;
  }
  return null;
}

function extend(drawn: string, want: string, seg: Segment): Segment {
  let { a, b, wi, wj } = seg;
  while (a > 0 && wi > 0 && drawn[a - 1] === want[wi - 1]) {
    a--;
    wi--;
  }
  while (b < drawn.length && wj < want.length && drawn[b] === want[wj]) {
    b++;
    wj++;
  }
  return { a, b, wi, wj };
}

/** The passage picked up again within MAX_GAP drawn letters after `cur`. */
function resumeAfter(drawn: string, want: string, cur: Segment): Segment | null {
  for (let skip = 0; skip <= MAX_SKIP && cur.wj + skip < want.length; skip++) {
    const from = cur.wj + skip;
    const len = Math.min(RESUME_KEY, want.length - from);
    // A short tail is easy to find by chance: look for it only just after the interruption.
    const reach = len < RESUME_KEY ? 60 : MAX_GAP;
    const hit = drawn.indexOf(want.slice(from, from + len), cur.b);
    if (hit >= 0 && hit - cur.b <= reach) return extendForward(drawn, want, { a: hit, b: hit + len, wi: from, wj: from + len });
  }
  return null;
}

/** The passage picked up again within MAX_GAP drawn letters before `cur`. */
function resumeBefore(drawn: string, want: string, cur: Segment): Segment | null {
  for (let skip = 0; skip <= MAX_SKIP && cur.wi - skip > 0; skip++) {
    const to = cur.wi - skip;
    const len = Math.min(RESUME_KEY, to);
    const reach = len < RESUME_KEY ? 60 : MAX_GAP;
    const end = cur.a - len;
    if (end < 0) return null;
    const hit = drawn.lastIndexOf(want.slice(to - len, to), end);
    if (hit >= 0 && cur.a - (hit + len) <= reach) return extendBackward(drawn, want, { a: hit, b: hit + len, wi: to - len, wj: to });
  }
  return null;
}

function extendForward(drawn: string, want: string, seg: Segment): Segment {
  let { b, wj } = seg;
  while (b < drawn.length && wj < want.length && drawn[b] === want[wj]) {
    b++;
    wj++;
  }
  return { ...seg, b, wj };
}

function extendBackward(drawn: string, want: string, seg: Segment): Segment {
  let { a, wi } = seg;
  while (a > 0 && wi > 0 && drawn[a - 1] === want[wi - 1]) {
    a--;
    wi--;
  }
  return { ...seg, a, wi };
}
