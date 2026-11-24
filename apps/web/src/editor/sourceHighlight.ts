import { Extension, type Editor } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Span } from "@breadcrumb/analytics";
import { offsetsToRange, project } from "../capture/projection";
import { HIGHLIGHTED, type SourceKey } from "@breadcrumb/ui";

const key = new PluginKey<DecorationSet>("sourceHighlight");

export const SourceHighlight = Extension.create({
  name: "sourceHighlight",
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, set) {
            const next = tr.getMeta(key) as DecorationSet | undefined;
            return next ?? set.map(tr.mapping, tr.doc);
          },
        },
        props: {
          decorations: (state) => key.getState(state),
        },
      }),
    ];
  },
});

/**
 * Marks where text came from. `spans` are offsets into `text`; nothing is drawn unless `text`
 * still matches the editor (analysis runs a moment behind typing).
 */
export function setSourceHighlights(editor: Editor, spans: readonly Span[] | null, text: string | null): void {
  const projection = project(editor.state.doc);
  let set = DecorationSet.empty;
  if (spans && text === projection.text) {
    const decorations: Decoration[] = [];
    for (const s of spans) {
      const source: SourceKey = s.ann ? "annotated" : s.src;
      if (!HIGHLIGHTED.has(source)) continue;
      const range = offsetsToRange(projection, s.start, s.end);
      if (range) decorations.push(Decoration.inline(range.from, range.to, { class: `src src-${source}` }));
    }
    set = DecorationSet.create(editor.state.doc, decorations);
  }
  editor.view.dispatch(editor.state.tr.setMeta(key, set).setMeta("addToHistory", false));
}
