import { useEffect, useMemo, useState } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import type { JSONContent } from "@tiptap/core";
import { Placeholder } from "@tiptap/extensions";
import { Keyboard } from "lucide-react";
import { countWords, type Analysis } from "@breadcrumb/analytics";
import { Capture } from "../capture/extension";
import { project } from "../capture/projection";
import type { DraftRecorder } from "../recorder";
import { formatNumber, plural } from "@breadcrumb/ui";
import { SOURCE_INFO, HIGHLIGHTED, SOURCE_ORDER } from "@breadcrumb/ui";
import { documentExtensions, reconcileDraft } from "./extensions";
import { FindBar } from "./FindBar";
import { FindReplace } from "./findReplace";
import { LinkDialog } from "./LinkDialog";
import { EditorShortcuts, key } from "./shortcuts";
import { ShortcutsDialog } from "./ShortcutsDialog";
import { setSourceHighlights, SourceHighlight } from "./sourceHighlight";
import { Toolbar } from "./Toolbar";

interface Props {
  recorder: DraftRecorder;
  initialDoc: JSONContent | null;
  analysis: Analysis | null;
  showSources: boolean;
  onShowSourcesChange: (show: boolean) => void;
  onEditor?: (editor: Editor | null) => void;
}

export function WritingEditor({ recorder, initialDoc, analysis, showSources, onShowSourcesChange, onEditor }: Props) {
  const [findOpen, setFindOpen] = useState(false);
  const [findFocus, setFindFocus] = useState(0);
  const [linkOpen, setLinkOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  // Decided once per open: the history is the source of truth for the text.
  const initial = useMemo(() => reconcileDraft(initialDoc, recorder.getSnapshot().events), [initialDoc, recorder]);
  const openFind = () => {
    setFindOpen(true);
    setFindFocus((n) => n + 1);
  };

  const editor = useEditor({
    extensions: [
      ...documentExtensions(),
      Placeholder.configure({ placeholder: "Start writing here…" }),
      Capture.configure({ onChange: (change) => recorder.record(change) }),
      SourceHighlight,
      FindReplace,
      EditorShortcuts.configure({ onFind: openFind, onLink: () => setLinkOpen(true), onHelp: () => setHelpOpen(true) }),
    ],
    content: initial.content ?? "",
    editorProps: { attributes: { class: "draft-editor", "aria-label": "Your draft", "aria-multiline": "true", role: "textbox", spellcheck: "true" } },
  });

  // Attach to whichever editor instance is actually mounted (React may create and discard one in development).
  useEffect(() => {
    if (editor) recorder.attachDocument(() => editor.getJSON());
    onEditor?.(editor);
    return () => onEditor?.(null);
  }, [editor, recorder, onEditor]);

  useEffect(() => {
    if (editor) setSourceHighlights(editor, showSources ? (analysis?.spans ?? null) : null, analysis?.text ?? null);
  }, [editor, analysis, showSources]);

  if (!editor) return <div className="editor-shell" />;

  return (
    <div className="editor-shell">
      <Toolbar editor={editor} onLink={() => setLinkOpen(true)} onFind={openFind} />
      {findOpen && <FindBar editor={editor} focusToken={findFocus} onClose={() => setFindOpen(false)} />}
      {initial.restored && (
        <p className="notice notice-warn notice-inset" role="status">
          Your text was restored from its writing history. Its formatting (headings, bold, lists) may need redoing.
        </p>
      )}
      <EditorContent editor={editor} className="editor-surface" />
      {showSources && <SourceLegend />}
      <StatusBar editor={editor} showSources={showSources} onShowSourcesChange={onShowSourcesChange} onHelp={() => setHelpOpen(true)} />
      <LinkDialog editor={editor} open={linkOpen} onClose={() => setLinkOpen(false)} />
      <ShortcutsDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}

function StatusBar({
  editor,
  showSources,
  onShowSourcesChange,
  onHelp,
}: {
  editor: Editor;
  showSources: boolean;
  onShowSourcesChange: (v: boolean) => void;
  onHelp: () => void;
}) {
  const { words, chars, selectedWords } = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const text = project(e.state.doc).text;
      const { from, to, empty } = e.state.selection;
      return {
        words: countWords(text),
        chars: text.replace(/\n/g, "").length,
        selectedWords: empty ? null : countWords(e.state.doc.textBetween(from, to, " ")),
      };
    },
  });
  return (
    <div className="status-bar">
      <span className="status-count" aria-live="off">
        {selectedWords !== null ? `${formatNumber(selectedWords)} of ${plural(words, "word")} selected` : plural(words, "word")}
        <span className="muted"> · {plural(chars, "character")}</span>
      </span>
      <span className="spacer" />
      <label className="switch">
        <input type="checkbox" checked={showSources} onChange={(e) => onShowSourcesChange(e.target.checked)} />
        <span>Show sources</span>
      </label>
      <button type="button" className="tool" aria-label="Keyboard shortcuts" title={`Keyboard shortcuts (${key("/")})`} onClick={onHelp}>
        <Keyboard size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

function SourceLegend() {
  return (
    <ul className="source-legend" aria-label="What the marks mean">
      {SOURCE_ORDER.filter((s) => HIGHLIGHTED.has(s)).map((s) => (
        <li key={s}>
          <span className={`src src-${s}`}>{SOURCE_INFO[s].label}</span>
        </li>
      ))}
      <li className="muted">Unmarked text was typed.</li>
    </ul>
  );
}
