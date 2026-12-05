/**
 * Landmarks: short snippets of the text, spread through it, each with its character offset. When the panel points at
 * a passage, the page in the Doc looks for these on screen to learn where it is, and scrolls straight to the passage
 * instead of searching for it a screen at a time.
 *
 * Snippets are letters and digits only, lower-cased: the same normal form the page uses for the text Docs draws.
 */
export interface Landmark {
  key: string;
  at: number;
}

/** About one landmark per screen of text, and long enough to be distinctive. */
const EVERY = 1200;
const KEY_LEN = 32;
const LETTER = /[\p{L}\p{N}]/u;

let cached: { text: string; marks: Landmark[] } | null = null;

export function landmarksOf(text: string): Landmark[] {
  if (cached?.text === text) return cached.marks;
  // The whole text in normal form, and where each of its characters came from.
  let norm = "";
  const from: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!.toLowerCase();
    if (LETTER.test(ch)) {
      norm += ch;
      from.push(i);
    }
  }
  const counts = windowCounts(norm);
  const marks: Landmark[] = [];
  let next = 0;
  for (let n = 0; n + KEY_LEN <= norm.length; n++) {
    const at = from[n]!;
    if (at < next) continue;
    // Start on a word, so the snippet doesn't begin mid-word.
    if (at > 0 && LETTER.test(text[at - 1]!)) continue;
    // A snippet that occurs twice (a repeated heading, say) can't tell the page where it is.
    if (counts.get(counts.hashes[n]!) !== 1) continue;
    const key = norm.slice(n, n + KEY_LEN);
    marks.push({ key, at });
    next = at + EVERY;
  }
  cached = { text, marks };
  return marks;
}

/**
 * How often each KEY_LEN-character snippet of `norm` occurs, by a rolling hash of every snippet. Two hashes make a
 * false match very unlikely, and one only makes a unique snippet look repeated, so it is skipped: never a wrong
 * landmark. (Searching the whole text for each snippet takes seconds on a long Doc.)
 */
function windowCounts(norm: string): Map<number, number> & { hashes: number[] } {
  const P1 = 2_147_483_629;
  const P2 = 1_000_000_007;
  const B = 131;
  // B^(KEY_LEN - 1), to take the first character out of the window.
  let top1 = 1;
  let top2 = 1;
  for (let k = 1; k < KEY_LEN; k++) {
    top1 = (top1 * B) % P1;
    top2 = (top2 * B) % P2;
  }
  const hashes: number[] = [];
  const counts = new Map<number, number>() as Map<number, number> & { hashes: number[] };
  let h1 = 0;
  let h2 = 0;
  for (let i = 0; i < norm.length; i++) {
    const c = norm.charCodeAt(i);
    if (i >= KEY_LEN) {
      const out = norm.charCodeAt(i - KEY_LEN);
      h1 = (h1 - ((out * top1) % P1) + P1) % P1;
      h2 = (h2 - ((out * top2) % P2) + P2) % P2;
    }
    h1 = (h1 * B + c) % P1;
    h2 = (h2 * B + c) % P2;
    if (i >= KEY_LEN - 1) {
      const h = h1 * 1_048_576 + (h2 % 1_048_576);
      hashes.push(h);
      counts.set(h, (counts.get(h) ?? 0) + 1);
    }
  }
  counts.hashes = hashes;
  return counts;
}
