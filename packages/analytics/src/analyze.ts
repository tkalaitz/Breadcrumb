import type { Annotation, Bundle, Disclosure } from "@breadcrumb/protocol";
import { buildAuthorship, composition, type Composition, type Span } from "./authorship";
import { revisionHeatmap, type Heatmap } from "./heatmap";
import { pasteLedger, type PasteEntry } from "./ledger";
import { pacing, type Pacing } from "./pacing";
import { conversationPrompts, promptChecks, type ConversationPrompt } from "./prompts";
import { revisionRhythm, type RevisionRhythm } from "./rhythm";
import type { TimeSpent } from "./timeSpent";
import { viewsFromBundle, type SessionView } from "./views";

export interface Analysis {
  views: SessionView[];
  text: string;
  spans: Span[];
  composition: Composition;
  pacing: Pacing;
  rhythm: RevisionRhythm;
  heatmap: Heatmap;
  ledger: PasteEntry[];
  prompts: ConversationPrompt[];
  /** Where the writing time went, character by character: add up a section's characters to get its time. */
  timeSpent: TimeSpent;
  /** What the prompts checked for, in plain words, whether or not they found anything. */
  checks: string[];
}

export interface AnalyzeOptions {
  annotations?: readonly Annotation[];
  disclosure?: Disclosure;
  timeZone?: string;
}

/** Every analytic in one pass. Used identically by the student's live panel and the reviewer's view. */
export function analyze(views: SessionView[], options: AnalyzeOptions = {}): Analysis {
  const annotations = options.annotations ?? [];
  const { spans, text, cuts, timeSpent } = buildAuthorship(views, annotations);
  const rhythm = revisionRhythm(views);
  const ledger = pasteLedger(views, spans, annotations, { text, cuts });
  return {
    views,
    text,
    spans,
    composition: composition(spans),
    pacing: pacing(views, { timeZone: options.timeZone }),
    rhythm,
    heatmap: revisionHeatmap(views),
    ledger,
    prompts: conversationPrompts({ finalText: text, spans, ledger, rhythm, disclosure: options.disclosure }),
    timeSpent,
    checks: promptChecks(Boolean(options.disclosure)),
  };
}

export function analyzeBundle(bundle: Bundle, options: { timeZone?: string } = {}): Analysis {
  return analyze(viewsFromBundle(bundle), {
    annotations: bundle.payload.annotations,
    disclosure: bundle.payload.disclosure,
    timeZone: options.timeZone,
  });
}
