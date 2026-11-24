import { useEffect, useState } from "react";
import type { Editor } from "@tiptap/core";
import { Dialog } from "@breadcrumb/ui";
import { SOURCE_META } from "../capture/extension";

/** Adds a scheme if missing, and refuses anything that isn't a web or email link. */
export function normalizeUrl(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : value.includes("@") && !value.includes("/") ? `mailto:${value}` : `https://${value}`;
  try {
    const url = new URL(withScheme);
    return ["http:", "https:", "mailto:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

export function LinkDialog({ editor, open, onClose }: { editor: Editor; open: boolean; onClose: () => void }) {
  const [href, setHref] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [hasSelection, setHasSelection] = useState(false);
  const [existing, setExisting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const current = editor.getAttributes("link").href as string | undefined;
    const { from, to, empty } = editor.state.selection;
    setHref(current ?? "");
    setExisting(Boolean(current));
    setHasSelection(!empty || Boolean(current));
    setText(empty ? "" : editor.state.doc.textBetween(from, to, " "));
    setError(null);
  }, [open, editor]);

  const save = () => {
    const url = normalizeUrl(href);
    if (!url) return setError("Enter a web address (like example.com) or an email address.");
    if (hasSelection) {
      editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
    } else {
      const label = text.trim() || url;
      editor
        .chain()
        .focus()
        .command(({ tr, state }) => {
          const from = state.selection.from;
          tr.insertText(label, from);
          tr.addMark(from, from + label.length, state.schema.marks.link!.create({ href: url }));
          tr.setMeta(SOURCE_META, "typed"); // typed by the writer, in this dialog
          return true;
        })
        .run();
    }
    onClose();
  };

  return (
    <Dialog open={open} title={existing ? "Edit link" : "Add link"} onClose={onClose}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        {!hasSelection && (
          <label className="field">
            <span>Text to show</span>
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Optional" />
          </label>
        )}
        <label className="field">
          <span>Link</span>
          <input
            value={href}
            onChange={(e) => setHref(e.target.value)}
            placeholder="example.com"
            inputMode="url"
            autoComplete="off"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "link-error" : undefined}
            data-autofocus={hasSelection ? "" : undefined}
          />
        </label>
        {error && (
          <p id="link-error" className="error-text small" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          {existing && (
            <button
              type="button"
              className="button button-quiet"
              onClick={() => {
                editor.chain().focus().extendMarkRange("link").unsetLink().run();
                onClose();
              }}
            >
              Remove link
            </button>
          )}
          <span className="spacer" />
          <button type="button" className="button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary">
            {existing ? "Update" : "Add link"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
