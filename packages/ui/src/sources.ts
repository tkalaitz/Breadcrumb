import type { SpanSource } from "@breadcrumb/analytics";
import type { Annotation } from "@breadcrumb/protocol";

export type SourceKey = SpanSource | "annotated";

export const SOURCE_INFO: Record<SourceKey, { label: string; hint: string }> = {
  typed: { label: "Typed", hint: "Text typed in this Doc, one letter at a time." },
  dictation: { label: "Dictated", hint: "Text entered with the Breadcrumb dictation button." },
  burst: {
    label: "Dictation or text expander",
    hint: "Several words that appeared at once without a paste, for example from your computer's dictation or a text expander.",
  },
  ime: { label: "Input method", hint: "Text composed with an input method (IME), for example for Chinese, Japanese or accented letters." },
  autocorrect: { label: "Autocorrect", hint: "Text from a spellcheck or autocorrect replacement." },
  replace: { label: "Find-and-replace text", hint: "Text entered in find and replace." },
  block: {
    label: "Added all at once",
    hint: "Several words that appeared in a single edit instead of being typed letter by letter. Google's edit history does not say how. It can be a paste, voice typing, Smart Compose, an accepted suggestion, or text written in a different app.",
  },
  "paste-internal": { label: "Moved within draft", hint: "Text copied from one part of this draft and pasted into a different part." },
  "paste-external": {
    label: "Pasted from elsewhere",
    hint: "Text pasted or dragged into this draft from a different document or app. Breadcrumb saw the paste on this computer, so Breadcrumb on other computers shows this text as “Added all at once”.",
  },
  annotated: { label: "Commented", hint: "Text the writer commented on, for example a quotation or text from an assistive tool." },
  undo: { label: "Undo", hint: "Text restored by undo." },
  redo: { label: "Redo", hint: "Text restored by redo." },
  private: { label: "Private session", hint: "Text from a session that the writer kept private." },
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

/**
 * The text-sources chart shows five groups at most: one hue for text typed in the Doc, ink for pastes from
 * elsewhere, and greys for the rest. The smaller sources share "Other", and its tip lists them.
 */
export type SourceGroup = "typed" | "paste-external" | "block" | "annotated" | "other";

export const GROUP_ORDER: readonly SourceGroup[] = ["typed", "paste-external", "block", "annotated", "other"];

export function groupOf(key: SourceKey): SourceGroup {
  return key === "typed" || key === "paste-external" || key === "block" || key === "annotated" ? key : "other";
}

export const ANNOTATION_KIND_INFO: Record<Annotation["kind"], { label: string; hint: string }> = {
  quotation: { label: "Quotation", hint: "Words from a source that you will cite." },
  "my-own-notes": { label: "My own notes", hint: "Text that you wrote first in a different place, for example notes or an outline." },
  "assistive-tool": { label: "Assistive tool", hint: "Dictation, word prediction or a different tool that you need." },
  "ai-assisted": { label: "AI-assisted", hint: "AI use that your disclosure for this assignment includes." },
  other: { label: "Something else", hint: "Explain in the note." },
};
