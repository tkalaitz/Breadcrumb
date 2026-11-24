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
  return flat.length <= max ? flat : `${flat.slice(0, max - 1).trimEnd()}…`;
}
