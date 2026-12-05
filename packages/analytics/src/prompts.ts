import { makeTextAnchor, type AiTask, type CommentAnchor, type Disclosure, type PolicyTier } from "@breadcrumb/protocol";

/** Plain-language names for AI tasks, for prompt text. */
export const AI_TASK_LABEL: Record<AiTask, string> = {
  brainstorming: "brainstorming",
  outlining: "outlining",
  research: "research",
  "feedback-on-draft": "feedback on a draft",
  "grammar-proofreading": "grammar and proofreading",
  translation: "translation",
  "drafting-text": "drafting text",
  other: "other tasks",
};

const listFormat = new Intl.ListFormat("en", { style: "long", type: "conjunction" });
import type { Span, SpanSource } from "./authorship";
import { passageOf, type PasteEntry } from "./ledger";
import type { RevisionRhythm } from "./rhythm";
import { countWords, placeOf } from "./util";

export type PromptRule = "large-external-paste" | "large-block" | "large-blocks-summary" | "single-sitting" | "disclosure-outside-policy";

/**
 * A neutral question for the writer and reviewer to discuss. Never a verdict.
 * Messages are addressed to the writer ("you"), so they read the same in both views:
 * the writer sees questions a reviewer might ask them; a reviewer sees questions to ask the writer.
 */
export interface ConversationPrompt {
  id: string;
  rule: PromptRule;
  message: string;
  anchor: CommentAnchor;
  /** For a question about many passages at once: each passage, top to bottom of the text, so a reader can see them. */
  passages?: PromptPassage[];
}

/** One passage behind a question, by the insertion it came from. `from` and `to` are its extent in the final text. */
export interface PromptPassage {
  seq: number;
  from: number;
  to: number;
  words: number;
}

/** Placeholder defaults; see SPEC open question 1. */
export const PERMITTED_TASKS: Record<PolicyTier, readonly AiTask[]> = {
  none: [],
  limited: ["brainstorming", "research", "grammar-proofreading"],
  "permitted-with-disclosure": [
    "brainstorming",
    "outlining",
    "research",
    "feedback-on-draft",
    "grammar-proofreading",
    "translation",
    "other",
  ],
  open: ["brainstorming", "outlining", "research", "feedback-on-draft", "grammar-proofreading", "translation", "drafting-text", "other"],
};

/** Input methods that legitimately insert many characters at once. Prompts never count them. */
const EXEMPT: ReadonlySet<SpanSource> = new Set(["dictation", "burst", "ime", "autocorrect", "private", "block"]);

export const PROMPT_THRESHOLDS = {
  externalPasteWords: 40,
  /** Past this many unexplained blocks, they're summarized in one prompt instead of one each. */
  maxBlockPrompts: 3,
  singleSittingShare: 0.8,
  singleSittingMaxDeletionRatio: 0.05,
  singleSittingMinChars: 500,
};

/**
 * What the questions look for, in plain words, so a reader can see what was checked even when nothing was found.
 * Built from the same thresholds as the rules below. The AI-disclosure check runs only when there is a disclosure.
 */
export function promptChecks(withDisclosure = false): string[] {
  const words = PROMPT_THRESHOLDS.externalPasteWords;
  const share = Math.round(PROMPT_THRESHOLDS.singleSittingShare * 100);
  return [
    `${words} or more words that appeared all at once, such as a paste`,
    `${share}% or more of the text written in one sitting, with almost no revising`,
    ...(withDisclosure ? ["AI uses in the writer's disclosure that the assignment policy doesn't allow"] : []),
  ];
}

/** "Paragraph 2 contains 60 words that were pasted in", or "Almost all of the text (5,426 words) was pasted in". */
function pastedMessage(place: string, words: number): string {
  if (place.endsWith("of the text")) return `${place} (${words} words) was pasted in. Where is it from?`;
  return `${place} ${place.startsWith("Paragraphs") ? "contain" : "contains"} ${words} words that were pasted in. Where are they from?`;
}

export interface PromptInput {
  finalText: string;
  spans: readonly Span[];
  ledger: readonly PasteEntry[];
  rhythm: RevisionRhythm;
  disclosure?: Disclosure;
  permittedTasks?: Record<PolicyTier, readonly AiTask[]>;
}

export function conversationPrompts(input: PromptInput): ConversationPrompt[] {
  const prompts: ConversationPrompt[] = [];
  const { finalText, spans } = input;

  // Rule 1: a large external paste that survives into the final text, without an annotation.
  for (const entry of input.ledger) {
    if (entry.src !== "paste-external" || entry.annotation) continue;
    const pieces = spans.filter((s) => s.seq === entry.seq);
    if (!pieces.length) continue;
    const words = countWords(pieces.map((s) => finalText.slice(s.start, s.end)).join(" "));
    if (words < PROMPT_THRESHOLDS.externalPasteWords) continue;
    const { from, to } = passageOf(spans, entry.seq)!;
    prompts.push({
      id: `large-external-paste:${entry.seq}`,
      rule: "large-external-paste",
      message: pastedMessage(placeOf(finalText, from, to, words), words),
      anchor: makeTextAnchor(finalText, from, to),
    });
  }

  // Rule 1b: large blocks whose origin wasn't recorded (imported histories such as Google Docs).
  // The same question in gentler words, since nobody saw a paste. Many blocks collapse into one summary,
  // so a writer who drafts elsewhere and brings text in isn't buried in prompts.
  const total = spans.reduce((n, s) => n + s.end - s.start, 0);
  const blocks = input.ledger
    .filter((e) => e.src === "block" && !e.annotation)
    .map((entry) => {
      const pieces = spans.filter((s) => s.seq === entry.seq);
      if (!pieces.length) return null;
      const words = countWords(pieces.map((s) => finalText.slice(s.start, s.end)).join(" "));
      const { from, to } = passageOf(spans, entry.seq)!;
      return { entry, words, from, to };
    })
    .filter((b): b is NonNullable<typeof b> => b !== null && b.words >= PROMPT_THRESHOLDS.externalPasteWords);
  if (blocks.length > PROMPT_THRESHOLDS.maxBlockPrompts) {
    const blockChars = spans.filter((s) => s.src === "block" && !s.ann).reduce((n, s) => n + s.end - s.start, 0);
    const share = total ? Math.round((blockChars / total) * 100) : 0;
    prompts.push({
      id: "large-blocks-summary",
      rule: "large-blocks-summary",
      message: `${share}% of this text appeared all at once instead of being typed here, in ${blocks.length} chunks of ${PROMPT_THRESHOLDS.externalPasteWords} or more words. Did you write it somewhere else first?`,
      anchor: { type: "general" },
      passages: blocks.map((b) => ({ seq: b.entry.seq, from: b.from, to: b.to, words: b.words })).sort((a, b) => a.from - b.from),
    });
  } else {
    for (const b of blocks) {
      prompts.push({
        id: `large-block:${b.entry.seq}`,
        rule: "large-block",
        message: `${placeOf(finalText, b.from, b.to, b.words)} appeared all at once (${b.words} words) instead of being typed here. Where did you write it?`,
        anchor: makeTextAnchor(finalText, b.from, b.to),
      });
    }
  }

  // Rule 2: most of the text written in one sitting with very little revision.
  if (total >= PROMPT_THRESHOLDS.singleSittingMinChars && input.rhythm.deletionRatio < PROMPT_THRESHOLDS.singleSittingMaxDeletionRatio) {
    const bySession = new Map<number, number>();
    for (const s of spans) {
      if (s.ann || EXEMPT.has(s.src)) continue;
      bySession.set(s.session, (bySession.get(s.session) ?? 0) + s.end - s.start);
    }
    for (const [session, chars] of bySession) {
      if (chars / total >= PROMPT_THRESHOLDS.singleSittingShare) {
        prompts.push({
          id: `single-sitting:${session}`,
          rule: "single-sitting",
          message: "You wrote most of this text in one sitting, with little revision. How did you plan it?",
          anchor: { type: "process", sessionIndex: session },
        });
      }
    }
  }

  // Rule 3: disclosed AI tasks that the assignment's policy tier doesn't list.
  const d = input.disclosure;
  if (d?.usedAI) {
    const permitted = new Set((input.permittedTasks ?? PERMITTED_TASKS)[d.policyTier]);
    const outside = d.tasks.filter((t) => !permitted.has(t));
    if (outside.length) {
      prompts.push({
        id: "disclosure-outside-policy",
        rule: "disclosure-outside-policy",
        message: `Your AI disclosure includes ${listFormat.format(outside.map((t) => AI_TASK_LABEL[t]))}. The assignment policy does not list ${outside.length > 1 ? "these uses" : "this use"} as allowed. How did you use AI for ${outside.length > 1 ? "them" : "it"}?`,
        anchor: { type: "general" },
      });
    }
  }

  return prompts;
}
