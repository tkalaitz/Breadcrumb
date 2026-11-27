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
  const marks: Landmark[] = [];
  let next = 0;
  for (let n = 0; n + KEY_LEN <= norm.length; n++) {
    const at = from[n]!;
    if (at < next) continue;
    // Start on a word, so the snippet doesn't begin mid-word.
    if (at > 0 && LETTER.test(text[at - 1]!)) continue;
    const key = norm.slice(n, n + KEY_LEN);
    // A snippet that occurs twice (a repeated heading, say) can't tell the page where it is.
    if (norm.indexOf(key) !== norm.lastIndexOf(key)) continue;
    marks.push({ key, at });
    next = at + EVERY;
  }
  cached = { text, marks };
  return marks;
}
