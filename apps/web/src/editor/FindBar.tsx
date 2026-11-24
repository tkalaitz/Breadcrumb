import { useEffect, useRef, useState } from "react";
import { useEditorState } from "@tiptap/react";
import type { Editor } from "@tiptap/core";
import { ArrowDown, ArrowUp, CaseSensitive, X } from "lucide-react";
import { plural } from "@breadcrumb/ui";
import { clearSearch, getFindState, replaceAll, replaceCurrent, setSearch, stepMatch } from "./findReplace";

export function FindBar({ editor, onClose, focusToken }: { editor: Editor; onClose: () => void; focusToken: number }) {
  const [query, setQuery] = useState(() => {
    const { from, to, empty } = editor.state.selection;
    return empty ? "" : editor.state.doc.textBetween(from, to, " ").slice(0, 200);
  });
  const [replacement, setReplacement] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const findInput = useRef<HTMLInputElement>(null);
  const { count, current } = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const s = getFindState(e.state);
      return { count: s.matches.length, current: s.current };
    },
  });

  useEffect(() => {
    findInput.current?.focus();
    findInput.current?.select();
  }, [focusToken]);

  useEffect(() => {
    setSearch(editor, query, caseSensitive);
  }, [editor, query, caseSensitive]);

  useEffect(() => () => clearSearch(editor), [editor]);

  const close = () => {
    onClose();
    editor.commands.focus();
  };

  const status = !query ? "" : count ? `${current + 1} of ${count}` : "No results";

  return (
    <div
      className="find-bar"
      role="search"
      aria-label="Find and replace"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          close();
        }
      }}
    >
      <div className="find-row">
        <input
          ref={findInput}
          className="find-input"
          aria-label="Find"
          placeholder="Find"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              stepMatch(editor, e.shiftKey ? -1 : 1);
            }
          }}
        />
        <span className="find-count" aria-live="polite">
          {status}
        </span>
        <button type="button" className="tool" aria-label="Previous match" title="Previous (Shift+Enter)" disabled={!count} onClick={() => stepMatch(editor, -1)}>
          <ArrowUp size={16} />
        </button>
        <button type="button" className="tool" aria-label="Next match" title="Next (Enter)" disabled={!count} onClick={() => stepMatch(editor, 1)}>
          <ArrowDown size={16} />
        </button>
        <button type="button" className="tool" aria-label="Match case" title="Match case" aria-pressed={caseSensitive} onClick={() => setCaseSensitive((v) => !v)}>
          <CaseSensitive size={18} />
        </button>
        <button type="button" className="tool find-close" aria-label="Close find and replace" title="Close (Esc)" onClick={close}>
          <X size={16} />
        </button>
      </div>
      <div className="find-row">
        <input
          className="find-input"
          aria-label="Replace with"
          placeholder="Replace with"
          value={replacement}
          onChange={(e) => setReplacement(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              replaceCurrent(editor, replacement);
            }
          }}
        />
        <button type="button" className="button button-small" disabled={!count} onClick={() => replaceCurrent(editor, replacement)}>
          Replace
        </button>
        <button
          type="button"
          className="button button-small"
          disabled={!count}
          onClick={() => {
            const n = replaceAll(editor, replacement);
            setAnnouncement(`Replaced ${plural(n, "match", "matches")}.`);
          }}
        >
          Replace all
        </button>
        <span className="sr-only" aria-live="polite">
          {announcement}
        </span>
      </div>
    </div>
  );
}
