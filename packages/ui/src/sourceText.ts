import type { Analysis } from "@breadcrumb/analytics";
import { groupOf, type SourceGroup, type SourceKey } from "./sources";
import type { OutlineEntry } from "./summary";

/** A run of text from one source. `key` is null for typed text, which the coloured text leaves plain. */
export interface SourceRun {
  text: string;
  key: SourceKey | null;
  group: SourceGroup;
}

export interface SourceParagraph {
  /** Offset of the paragraph's first character in the text. */
  from: number;
  /** "title" and "heading" when the Doc's paragraph styles say so. */
  role: "title" | "heading" | "body";
  runs: SourceRun[];
}

/**
 * The current text, paragraph by paragraph, cut into runs by where each piece came from: the coloured text of the
 * report. Typed text is one plain run; other sources keep their own key, so a reader can tell a paste from a block
 * from a moved passage. Empty lines are left out. `outline` marks titles and headings (a style counts only where it
 * still sits at the end of a line).
 */
export function sourceParagraphs(analysis: Pick<Analysis, "text" | "spans">, outline: readonly OutlineEntry[] = []): SourceParagraph[] {
  const { text } = analysis;
  const spans = [...analysis.spans].sort((a, b) => a.start - b.start);
  const styles = new Map(outline.map((o) => [o.at, o.kind]));
  const out: SourceParagraph[] = [];
  let i = 0;
  let from = 0;
  for (const line of text.split("\n")) {
    const to = from + line.length;
    if (line.trim()) {
      const runs: SourceRun[] = [];
      const push = (a: number, b: number, key: SourceKey | null) => {
        if (b <= a) return;
        const last = runs[runs.length - 1];
        if (last && last.key === key) last.text += text.slice(a, b);
        else runs.push({ text: text.slice(a, b), key, group: key === null ? "typed" : key === "annotated" ? "annotated" : groupOf(key) });
      };
      let at = from;
      while (i < spans.length && spans[i]!.end <= from) i++;
      for (let j = i; j < spans.length && spans[j]!.start < to; j++) {
        const s = spans[j]!;
        const a = Math.max(s.start, from);
        const b = Math.min(s.end, to);
        // Text the map doesn't cover (it shouldn't happen) reads as plain.
        push(at, a, null);
        push(a, b, s.ann ? "annotated" : s.src === "typed" ? null : s.src);
        at = Math.max(at, b);
      }
      push(at, to, null);
      const style = styles.get(to);
      out.push({ from, role: style === "title" || style === "subtitle" ? "title" : style === "heading" ? "heading" : "body", runs });
    }
    from = to + 1;
  }
  return out;
}
