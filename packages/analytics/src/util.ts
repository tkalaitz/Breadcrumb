export function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

/** 1-based paragraph number of the paragraph containing `offset`, counting non-empty lines. */
export function paragraphNumber(text: string, offset: number): number {
  const lines = text.slice(0, offset).split("\n");
  return lines.slice(0, -1).filter((l) => l.trim()).length + 1;
}

/** Share of a text's words a passage needs before it is named as the whole text rather than by paragraph. */
export const MOST_OF_TEXT_SHARE = 0.9;

/**
 * Where a passage sits, in words a reader can follow: "Paragraph 3", "Paragraphs 3–7",
 * or "Almost all of the text" when a passage over several paragraphs holds most of the words. `words` is the passage's own
 * word count when it is known (a passage can have other text between its pieces); otherwise it is counted.
 */
export function placeOf(text: string, from: number, to: number, words = countWords(text.slice(from, to))): string {
  const first = paragraphNumber(text, from);
  const last = paragraphNumber(text, Math.max(from, to - 1));
  if (last === first) return `Paragraph ${first}`;
  const total = countWords(text);
  if (total && words / total >= MOST_OF_TEXT_SHARE) return words >= total ? "All of the text" : "Almost all of the text";
  return `Paragraphs ${first}–${last}`;
}

export function excerpt(text: string, max = 80): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max - 1);
  // End on a whole word, unless that would lose more than a third of the excerpt (one very long word, say).
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.66 ? cut.slice(0, space) : cut).replace(/[\s,;:.–—-]+$/, "")}…`;
}
