import type { Annotation } from "@breadcrumb/protocol";
import { annotationLookup, type Span } from "./authorship";
import { countWords, excerpt } from "./util";
import type { SessionView } from "./views";

/** Blocks smaller than this aren't listed: in imported histories, short multi-character inserts are routine. */
export const LEDGER_MIN_BLOCK_CHARS = 100;

export interface PasteEntry {
  seq: number;
  t: number;
  session: number;
  /** "block": a large insertion whose origin wasn't recorded (imported edit history). */
  src: "paste-internal" | "paste-external" | "block";
  chars: number;
  words: number;
  excerpt: string;
  annotation?: Annotation;
  /** Characters from this paste still present in the final text. */
  surviving: number;
}

export function pasteLedger(views: readonly SessionView[], spans: readonly Span[], annotations: readonly Annotation[] = []): PasteEntry[] {
  const annotationFor = annotationLookup(annotations);
  const surviving = new Map<number, number>();
  for (const s of spans) if (s.seq !== undefined) surviving.set(s.seq, (surviving.get(s.seq) ?? 0) + s.end - s.start);

  const entries: PasteEntry[] = [];
  for (const v of views) {
    for (const e of v.events) {
      const listed =
        e.src === "paste-internal" || e.src === "paste-external" || (e.src === "block" && e.ins.length >= LEDGER_MIN_BLOCK_CHARS);
      if (!listed) continue;
      const annotation = annotationFor(e.seq);
      entries.push({
        seq: e.seq,
        t: e.t,
        session: v.index,
        src: e.src as PasteEntry["src"],
        chars: e.ins.length,
        words: countWords(e.ins),
        excerpt: excerpt(e.ins),
        ...(annotation ? { annotation } : {}),
        surviving: surviving.get(e.seq) ?? 0,
      });
    }
  }
  return entries;
}
