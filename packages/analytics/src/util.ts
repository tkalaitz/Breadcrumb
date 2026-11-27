export function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

/** 1-based paragraph number of the paragraph containing `offset`, counting non-empty lines. */
export function paragraphNumber(text: string, offset: number): number {
  const lines = text.slice(0, offset).split("\n");
  return lines.slice(0, -1).filter((l) => l.trim()).length + 1;
}

export function excerpt(text: string, max = 80): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max - 1);
  // End on a whole word, unless that would lose more than a third of the excerpt (one very long word, say).
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.66 ? cut.slice(0, space) : cut).replace(/[\s,;:.–—-]+$/, "")}…`;
}
