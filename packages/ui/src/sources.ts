import type { SpanSource } from "@breadcrumb/analytics";
import type { Annotation, PolicyTier } from "@breadcrumb/protocol";

export type SourceKey = SpanSource | "annotated";

export const SOURCE_INFO: Record<SourceKey, { label: string; hint: string }> = {
  typed: { label: "Typed", hint: "Typed on a keyboard, one character at a time." },
  dictation: { label: "Dictated", hint: "Entered with Breadcrumb's dictation button." },
  burst: { label: "Text burst", hint: "Several characters at once without pasting, for example system dictation or a text expander." },
  ime: { label: "Input method", hint: "Composed with an input method (IME), for example for Chinese, Japanese or accented letters." },
  autocorrect: { label: "Autocorrect", hint: "A spellcheck or autocorrect replacement." },
  replace: { label: "Find and replace", hint: "Replacement text you entered in find and replace." },
  block: {
    label: "Added in one block",
    hint: "Several words arrived at once, and the document's history doesn't record how: a paste, voice typing, a suggestion, or text drafted elsewhere.",
  },
  "paste-internal": { label: "Moved within draft", hint: "Pasted from text copied out of this draft." },
  "paste-external": { label: "Pasted from elsewhere", hint: "Pasted or dropped in from outside this draft." },
  annotated: { label: "You added context", hint: "Text you've described, such as a quotation or an assistive tool." },
  undo: { label: "Undo", hint: "Restored by undo." },
  redo: { label: "Redo", hint: "Restored by redo." },
  private: { label: "Private session", hint: "Written in a session you kept private." },
};

export const SOURCE_ORDER: SourceKey[] = [
  "typed",
  "dictation",
  "burst",
  "ime",
  "autocorrect",
  "replace",
  "block",
  "paste-internal",
  "paste-external",
  "annotated",
  "undo",
  "redo",
  "private",
];

/** Sources drawn in the draft when "Show sources" is on. Ordinary typing stays unmarked. */
export const HIGHLIGHTED: ReadonlySet<SourceKey> = new Set(["dictation", "burst", "ime", "paste-internal", "paste-external", "annotated"]);

export const ANNOTATION_KIND_INFO: Record<Annotation["kind"], { label: string; hint: string }> = {
  quotation: { label: "Quotation", hint: "Words from a source, which you'll cite." },
  "my-own-notes": { label: "My own notes", hint: "Something you wrote elsewhere first, like notes or an outline." },
  "assistive-tool": { label: "Assistive tool", hint: "Dictation, word prediction or another tool you rely on." },
  "ai-assisted": { label: "AI-assisted", hint: "Covered by your AI disclosure for this assignment." },
  other: { label: "Something else", hint: "Explain in the note." },
};

export const POLICY_LABEL: Record<PolicyTier, string> = {
  none: "No AI use",
  limited: "Limited AI use",
  "permitted-with-disclosure": "AI allowed with disclosure",
  open: "Open AI use",
};
