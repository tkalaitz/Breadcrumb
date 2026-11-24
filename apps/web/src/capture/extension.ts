import { Extension } from "@tiptap/core";
import { Plugin, PluginKey, type Transaction } from "@tiptap/pm/state";
import type { Step } from "@tiptap/pm/transform";
import type { Source } from "@breadcrumb/protocol";
import { classify, type InputContext } from "./classify";
import { CopyMemory } from "./clipboard";
import { diffText, type TextChange } from "./diff";
import { posToOffset, project, type Projection } from "./projection";

export interface CapturedChange extends TextChange {
  src: Source;
}

/** Set on a transaction to label its source explicitly, e.g. `tr.setMeta(SOURCE_META, "dictation")`. */
export const SOURCE_META = "breadcrumbSource";

/** How long a DOM input signal stays attributable to the next change. */
const SIGNAL_WINDOW_MS = 300;

export interface CaptureStorage {
  last: Projection | null;
  copies: CopyMemory;
  pendingPaste: { origin: "internal" | "external"; at: number } | null;
  lastInput: { type: string; at: number } | null;
  composing: boolean;
  compositionEndedAt: number;
}

export interface CaptureOptions {
  onChange: (change: CapturedChange) => void;
}

declare module "@tiptap/core" {
  interface Storage {
    breadcrumbCapture: CaptureStorage;
  }
}

const captureKey = new PluginKey("breadcrumbCapture");

/** Text offset (in `before`) where a single step touched the document, used to place ambiguous edits. */
function stepHint(step: Step, before: Projection): number | undefined {
  let hint: number | undefined;
  step.getMap().forEach((oldStart) => {
    hint = hint === undefined ? oldStart : Math.min(hint, oldStart);
  });
  return hint === undefined ? undefined : posToOffset(before, hint);
}

function selectedText(state: { doc: { textBetween(a: number, b: number, sep: string): string }; selection: { from: number; to: number } }) {
  const { from, to } = state.selection;
  return from === to ? "" : state.doc.textBetween(from, to, "\n");
}

/**
 * Records every change to the document's plain text as a classified edit.
 * Captures only document edits: no keystroke timing, no clipboard contents, nothing outside the editor.
 */
export const Capture = Extension.create<CaptureOptions, CaptureStorage>({
  name: "breadcrumbCapture",

  addOptions() {
    return { onChange: () => {} };
  },

  addStorage() {
    return {
      last: null,
      copies: new CopyMemory(),
      pendingPaste: null,
      lastInput: null,
      composing: false,
      compositionEndedAt: 0,
    };
  },

  onCreate() {
    this.storage.last = project(this.editor.state.doc);
  },

  onTransaction({ transaction, appendedTransactions }) {
    const storage = this.storage;
    let previous = storage.last ?? project(transaction.before);
    const finalText = project(this.editor.state.doc);
    if (previous.text === finalText.text) {
      storage.last = finalText;
      return;
    }

    const now = performance.now();
    const composing = this.editor.view.composing || storage.composing || now - storage.compositionEndedAt < SIGNAL_WINDOW_MS;
    const inputType = storage.lastInput && now - storage.lastInput.at < SIGNAL_WINDOW_MS ? storage.lastInput.type : undefined;
    const pasteOrigin = storage.pendingPaste && now - storage.pendingPaste.at < 2_000 ? storage.pendingPaste.origin : undefined;

    const contextFor = (tr: Transaction): InputContext => {
      const ctx: InputContext = { composing };
      const explicit = tr.getMeta(SOURCE_META) as Source | undefined;
      if (explicit) ctx.explicit = explicit;
      const history = tr.getMeta("history$") as { redo: boolean } | undefined;
      if (history) ctx.history = history.redo ? "redo" : "undo";
      const uiEvent = tr.getMeta("uiEvent") as InputContext["uiEvent"];
      if (uiEvent) ctx.uiEvent = uiEvent;
      if (pasteOrigin) ctx.pasteOrigin = pasteOrigin;
      if (inputType) ctx.inputType = inputType;
      return ctx;
    };

    // Record each step separately, so a change that touches several places at once
    // (find-and-replace, table edits, input rules) keeps the text between them attributed correctly.
    // Transactions appended by plugins inherit the root transaction's context.
    const rootContext = contextFor(transaction);
    for (const tr of [transaction, ...appendedTransactions]) {
      const ctx = tr === transaction ? rootContext : { ...rootContext, ...contextFor(tr) };
      tr.steps.forEach((step, i) => {
        const next = project(i + 1 < tr.steps.length ? tr.docs[i + 1]! : tr.doc);
        const change = diffText(previous.text, next.text, stepHint(step, previous));
        if (change) this.options.onChange({ ...change, src: classify(ctx, change.ins) });
        previous = next;
      });
    }

    // Safety net: the log must always replay to exactly what the editor shows.
    if (previous.text !== finalText.text) {
      const change = diffText(previous.text, finalText.text);
      if (change) this.options.onChange({ ...change, src: classify(rootContext, change.ins) });
    }
    storage.last = finalText;
    if (rootContext.uiEvent === "paste" || rootContext.uiEvent === "drop") storage.pendingPaste = null;
  },

  addProseMirrorPlugins() {
    const storage = this.storage;
    return [
      new Plugin({
        key: captureKey,
        props: {
          handlePaste(_view, event) {
            const text = event.clipboardData?.getData("text/plain") ?? "";
            storage.pendingPaste = { origin: storage.copies.has(text) ? "internal" : "external", at: performance.now() };
            return false;
          },
          handleDrop(_view, event, _slice, moved) {
            const text = event.dataTransfer?.getData("text/plain") ?? "";
            storage.pendingPaste = { origin: moved || storage.copies.has(text) ? "internal" : "external", at: performance.now() };
            return false;
          },
          handleDOMEvents: {
            copy(view) {
              storage.copies.remember(selectedText(view.state));
              return false;
            },
            cut(view) {
              storage.copies.remember(selectedText(view.state));
              return false;
            },
            compositionstart() {
              storage.composing = true;
              return false;
            },
            compositionend() {
              storage.composing = false;
              storage.compositionEndedAt = performance.now();
              return false;
            },
            beforeinput(_view, event) {
              storage.lastInput = { type: (event as InputEvent).inputType, at: performance.now() };
              return false;
            },
          },
        },
      }),
    ];
  },
});
