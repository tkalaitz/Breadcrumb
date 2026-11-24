import type { Source } from "@breadcrumb/protocol";

/** What the capture layer knew about the input that produced a change. */
export interface InputContext {
  /** Source set explicitly by Breadcrumb's own commands, e.g. the dictation button. */
  explicit?: Source;
  /** ProseMirror's uiEvent meta. */
  uiEvent?: "paste" | "drop" | "cut";
  /** For pastes and drops: whether the text was copied from this document. */
  pasteOrigin?: "internal" | "external";
  history?: "undo" | "redo";
  /** An input method composition is active or just ended. */
  composing?: boolean;
  /** The most recent `beforeinput` inputType, if it was recent enough to belong to this change. */
  inputType?: string;
}

const segmenter = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;

function isSingleCharacter(text: string): boolean {
  if (text === "\n") return true;
  if (segmenter) {
    const it = segmenter.segment(text)[Symbol.iterator]();
    it.next();
    return Boolean(it.next().done);
  }
  return [...text].length === 1;
}

/**
 * Labels a change by how it entered the document.
 * Principle: an unexplained multi-character insertion is a "burst", never a paste. Only an actual
 * clipboard or drag-and-drop event produces a paste label.
 */
export function classify(ctx: InputContext, ins: string): Source {
  if (ctx.explicit) return ctx.explicit;
  if (ctx.history) return ctx.history;
  if (!ins) return "delete";
  if (ctx.uiEvent === "paste" || ctx.uiEvent === "drop") {
    return ctx.pasteOrigin === "internal" ? "paste-internal" : "paste-external";
  }
  if (ctx.composing || ctx.inputType === "insertCompositionText") return "ime";
  if (ctx.inputType === "insertReplacementText") return "autocorrect";
  if (isSingleCharacter(ins)) return "typed";
  return "burst";
}
