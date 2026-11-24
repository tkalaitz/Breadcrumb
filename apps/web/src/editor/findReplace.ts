import { Extension, type Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { SOURCE_META } from "../capture/extension";

export interface Match {
  from: number;
  to: number;
}

export interface FindState {
  query: string;
  caseSensitive: boolean;
  matches: Match[];
  /** Index of the current match, or -1 when there are none. */
  current: number;
  decorations: DecorationSet;
}

const findKey = new PluginKey<FindState>("findReplace");

const EMPTY: FindState = { query: "", caseSensitive: false, matches: [], current: -1, decorations: DecorationSet.empty };

/** Matches within each textblock (a match never spans paragraphs). */
export function findMatches(doc: PMNode, query: string, caseSensitive: boolean): Match[] {
  if (!query) return [];
  const matches: Match[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    let text = "";
    const at: number[] = [];
    node.forEach((child, offset) => {
      if (child.isText) {
        const t = child.text ?? "";
        for (let i = 0; i < t.length; i++) at.push(pos + 1 + offset + i);
        text += t;
      } else {
        text += "￼"; // inline leaf such as a hard break: never part of a match
        at.push(pos + 1 + offset);
      }
    });
    let hay = text;
    let needle = query;
    if (!caseSensitive) {
      const lowered = text.toLowerCase();
      // Some characters change length when lowercased; fall back to an exact search for that block.
      if (lowered.length === text.length) {
        hay = lowered;
        needle = query.toLowerCase();
      }
    }
    for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + needle.length)) {
      matches.push({ from: at[i]!, to: at[i + needle.length - 1]! + 1 });
    }
    return false;
  });
  return matches;
}

function build(doc: PMNode, query: string, caseSensitive: boolean, current: number): FindState {
  const matches = findMatches(doc, query, caseSensitive);
  const index = matches.length ? Math.min(Math.max(current, 0), matches.length - 1) : -1;
  const decorations = DecorationSet.create(
    doc,
    matches.map((m, i) => Decoration.inline(m.from, m.to, { class: i === index ? "find-match find-current" : "find-match" })),
  );
  return { query, caseSensitive, matches, current: index, decorations };
}

type FindMeta = { query: string; caseSensitive: boolean; current?: number };

export const FindReplace = Extension.create({
  name: "findReplace",
  addProseMirrorPlugins() {
    return [
      new Plugin<FindState>({
        key: findKey,
        state: {
          init: () => EMPTY,
          apply(tr, value) {
            const meta = tr.getMeta(findKey) as FindMeta | undefined;
            if (meta) return build(tr.doc, meta.query, meta.caseSensitive, meta.current ?? 0);
            if (tr.docChanged && value.query) return build(tr.doc, value.query, value.caseSensitive, value.current);
            return value;
          },
        },
        props: {
          decorations: (state) => findKey.getState(state)?.decorations,
        },
      }),
    ];
  },
});

export function getFindState(state: EditorState): FindState {
  return findKey.getState(state) ?? EMPTY;
}

function revealCurrent(editor: Editor): void {
  const s = getFindState(editor.state);
  const m = s.matches[s.current];
  if (!m) return;
  editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, m.from, m.to)).scrollIntoView());
}

export function setSearch(editor: Editor, query: string, caseSensitive: boolean): void {
  editor.view.dispatch(editor.state.tr.setMeta(findKey, { query, caseSensitive, current: 0 } satisfies FindMeta));
  revealCurrent(editor);
}

export function clearSearch(editor: Editor): void {
  editor.view.dispatch(editor.state.tr.setMeta(findKey, { query: "", caseSensitive: false } satisfies FindMeta));
}

export function stepMatch(editor: Editor, delta: 1 | -1): void {
  const s = getFindState(editor.state);
  if (!s.matches.length) return;
  const current = (s.current + delta + s.matches.length) % s.matches.length;
  editor.view.dispatch(editor.state.tr.setMeta(findKey, { query: s.query, caseSensitive: s.caseSensitive, current } satisfies FindMeta));
  revealCurrent(editor);
}

/** Replaces the current match. Recorded with the "replace" source. */
export function replaceCurrent(editor: Editor, replacement: string): void {
  const s = getFindState(editor.state);
  const m = s.matches[s.current];
  if (!m) return;
  const tr = editor.state.tr.setMeta(SOURCE_META, "replace");
  if (replacement) tr.insertText(replacement, m.from, m.to);
  else tr.delete(m.from, m.to);
  editor.view.dispatch(tr);
  revealCurrent(editor);
}

/** Replaces every match in one undoable change. Each replacement is recorded as its own edit. */
export function replaceAll(editor: Editor, replacement: string): number {
  const s = getFindState(editor.state);
  if (!s.matches.length) return 0;
  const tr = editor.state.tr.setMeta(SOURCE_META, "replace");
  for (const m of [...s.matches].reverse()) {
    if (replacement) tr.insertText(replacement, m.from, m.to);
    else tr.delete(m.from, m.to);
  }
  editor.view.dispatch(tr);
  return s.matches.length;
}
