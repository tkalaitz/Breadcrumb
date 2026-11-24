import { Extension } from "@tiptap/core";

export const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
export const MOD = isMac ? "⌘" : "Ctrl+";
export const SHIFT = isMac ? "⇧" : "Shift+";
export const ALT = isMac ? "⌥" : "Alt+";

/** Display string for a shortcut, e.g. key("B") → "⌘B" on a Mac, "Ctrl+B" elsewhere. */
export const key = (k: string, mods: { shift?: boolean; alt?: boolean } = {}) =>
  `${MOD}${mods.alt ? ALT : ""}${mods.shift ? SHIFT : ""}${k}`;

export const SHORTCUT_GROUPS: { title: string; items: [string, string][] }[] = [
  {
    title: "Text",
    items: [
      ["Bold", key("B")],
      ["Italic", key("I")],
      ["Underline", key("U")],
      ["Strikethrough", key("S", { shift: true })],
      ["Highlight", key("H", { shift: true })],
      ["Superscript", key(".")],
      ["Subscript", key(",")],
      ["Link", key("K")],
    ],
  },
  {
    title: "Paragraphs",
    items: [
      ["Normal text", key("0", { alt: true })],
      ["Heading 1–3", key("1–3", { alt: true })],
      ["Bulleted list", key("8", { shift: true })],
      ["Numbered list", key("7", { shift: true })],
      ["Indent / outdent list item", "Tab / Shift+Tab"],
      ["Block quote", key("B", { shift: true })],
      ["Align left / center / right / justify", key("L / E / R / J", { shift: true })],
      ["Line break in a paragraph", "Shift+Enter"],
    ],
  },
  {
    title: "Editing",
    items: [
      ["Undo", key("Z")],
      ["Redo", isMac ? key("Z", { shift: true }) : key("Y")],
      ["Find and replace", key("F")],
      ["Paste without formatting", key("V", { shift: true })],
      ["Keyboard shortcuts", key("/")],
    ],
  },
  {
    title: "Typing shortcuts",
    items: [
      ["Heading", "# , ## or ### then space"],
      ["Bulleted list", "- or * then space"],
      ["Numbered list", "1. then space"],
      ["Block quote", "> then space"],
      ["Em dash", "--"],
      ["Smart quotes", "Typed automatically"],
    ],
  },
];

export interface EditorShortcutOptions {
  onFind: () => void;
  onLink: () => void;
  onHelp: () => void;
}

/** App-level shortcuts that open Breadcrumb's own panels from inside the editor. */
export const EditorShortcuts = Extension.create<EditorShortcutOptions>({
  name: "editorShortcuts",
  addOptions() {
    return { onFind: () => {}, onLink: () => {}, onHelp: () => {} };
  },
  addKeyboardShortcuts() {
    return {
      "Mod-f": () => {
        this.options.onFind();
        return true;
      },
      "Mod-k": () => {
        this.options.onLink();
        return true;
      },
      "Mod-/": () => {
        this.options.onHelp();
        return true;
      },
    };
  },
});
