import { useState } from "react";
import { useEditorState } from "@tiptap/react";
import type { Editor } from "@tiptap/core";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  ChevronDown,
  Ellipsis,
  Highlighter,
  Italic,
  Link,
  List,
  ListIndentDecrease,
  ListIndentIncrease,
  ListOrdered,
  Mic,
  Minus,
  Redo2,
  RemoveFormatting,
  Search,
  Strikethrough,
  Subscript,
  Superscript,
  Table,
  TextQuote,
  Underline,
  Undo2,
} from "lucide-react";
import { SOURCE_META } from "../capture/extension";
import { Dialog } from "@breadcrumb/ui";
import { Menu, type MenuItem } from "../lib/Menu";
import { key } from "./shortcuts";
import { useDictation } from "./useDictation";

const ICON = 16;
const DICTATION_ACK = "breadcrumb:dictation-ack";

function readAck(): boolean {
  try {
    return localStorage.getItem(DICTATION_ACK) === "1";
  } catch {
    return false;
  }
}

type Align = "left" | "center" | "right" | "justify";
const ALIGN_ICON: Record<Align, typeof AlignLeft> = { left: AlignLeft, center: AlignCenter, right: AlignRight, justify: AlignJustify };

interface Props {
  editor: Editor;
  onLink: () => void;
  onFind: () => void;
}

export function Toolbar({ editor, onLink, onFind }: Props) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      strike: e.isActive("strike"),
      highlight: e.isActive("highlight"),
      superscript: e.isActive("superscript"),
      subscript: e.isActive("subscript"),
      link: e.isActive("link"),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      quote: e.isActive("blockquote"),
      inTable: e.isActive("table"),
      heading: ([1, 2, 3] as const).find((level) => e.isActive("heading", { level })) ?? 0,
      align: ((["center", "right", "justify"] as const).find((a) => e.isActive({ textAlign: a })) ?? "left") as Align,
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
      canSink: e.can().sinkListItem("listItem"),
      canLift: e.can().liftListItem("listItem"),
    }),
  });

  const chain = () => editor.chain().focus();

  const dictation = useDictation((text) => {
    const { state } = editor;
    const { from } = state.selection;
    const before = state.doc.textBetween(Math.max(0, from - 1), from, "\n", " ");
    const spaced = before && !/\s/.test(before) ? ` ${text}` : text;
    editor.view.dispatch(state.tr.insertText(spaced).setMeta(SOURCE_META, "dictation").scrollIntoView());
  });
  const [explainDictation, setExplainDictation] = useState(false);
  const toggleDictation = () => {
    if (dictation.listening) return dictation.stop();
    if (!readAck()) return setExplainDictation(true);
    editor.commands.focus();
    dictation.start();
  };

  const tool = (label: string, Icon: typeof Bold, onClick: () => void, opts: { pressed?: boolean; disabled?: boolean; shortcut?: string } = {}) => (
    <button
      type="button"
      className="tool"
      aria-label={label}
      title={opts.shortcut ? `${label} (${opts.shortcut})` : label}
      aria-pressed={opts.pressed}
      disabled={opts.disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      <Icon size={ICON} strokeWidth={2.2} aria-hidden="true" />
    </button>
  );

  const styleName = s.heading ? `Heading ${s.heading}` : "Normal text";
  const styleItems: MenuItem[] = [
    { label: "Normal text", checked: s.heading === 0, shortcut: key("0", { alt: true }), onSelect: () => chain().setParagraph().run() },
    ...([1, 2, 3] as const).map(
      (level): MenuItem => ({
        label: `Heading ${level}`,
        checked: s.heading === level,
        shortcut: key(String(level), { alt: true }),
        onSelect: () => chain().setHeading({ level }).run(),
      }),
    ),
  ];

  const AlignIcon = ALIGN_ICON[s.align];
  const alignItems: MenuItem[] = (["left", "center", "right", "justify"] as const).map((a) => {
    const Icon = ALIGN_ICON[a];
    return {
      label: `Align ${a === "justify" ? "justified" : a}`,
      icon: <Icon size={ICON} />,
      checked: s.align === a,
      shortcut: key({ left: "L", center: "E", right: "R", justify: "J" }[a], { shift: true }),
      onSelect: () => chain().setTextAlign(a).run(),
    };
  });

  const tableItems: MenuItem[] = s.inTable
    ? [
        { label: "Add row above", onSelect: () => chain().addRowBefore().run() },
        { label: "Add row below", onSelect: () => chain().addRowAfter().run() },
        { label: "Add column left", onSelect: () => chain().addColumnBefore().run() },
        { label: "Add column right", onSelect: () => chain().addColumnAfter().run() },
        "separator",
        { label: "Delete row", onSelect: () => chain().deleteRow().run() },
        { label: "Delete column", onSelect: () => chain().deleteColumn().run() },
        { label: "Header row on/off", onSelect: () => chain().toggleHeaderRow().run() },
        "separator",
        { label: "Delete table", onSelect: () => chain().deleteTable().run() },
      ]
    : [
        { label: "Insert 2 × 2 table", onSelect: () => chain().insertTable({ rows: 2, cols: 2, withHeaderRow: false }).run() },
        { label: "Insert 3 × 3 table", onSelect: () => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
        { label: "Insert 4 × 4 table", onSelect: () => chain().insertTable({ rows: 4, cols: 4, withHeaderRow: true }).run() },
      ];

  const moreItems: MenuItem[] = [
    { label: "Superscript", icon: <Superscript size={ICON} />, checked: s.superscript, shortcut: key("."), onSelect: () => chain().toggleSuperscript().run() },
    { label: "Subscript", icon: <Subscript size={ICON} />, checked: s.subscript, shortcut: key(","), onSelect: () => chain().toggleSubscript().run() },
    "separator",
    { label: "Increase list indent", icon: <ListIndentIncrease size={ICON} />, disabled: !s.canSink, shortcut: "Tab", onSelect: () => chain().sinkListItem("listItem").run() },
    { label: "Decrease list indent", icon: <ListIndentDecrease size={ICON} />, disabled: !s.canLift, shortcut: "Shift+Tab", onSelect: () => chain().liftListItem("listItem").run() },
    { label: "Horizontal line", icon: <Minus size={ICON} />, onSelect: () => chain().setHorizontalRule().run() },
    "separator",
    { label: "Clear formatting", icon: <RemoveFormatting size={ICON} />, onSelect: () => chain().unsetAllMarks().clearNodes().run() },
  ];

  return (
    <>
      <div className="toolbar" role="toolbar" aria-label="Formatting">
        <div className="tool-group">
          {tool("Undo", Undo2, () => chain().undo().run(), { disabled: !s.canUndo, shortcut: key("Z") })}
          {tool("Redo", Redo2, () => chain().redo().run(), { disabled: !s.canRedo, shortcut: key("Z", { shift: true }) })}
        </div>
        <div className="tool-group">
          <Menu
            label={`Paragraph style: ${styleName}`}
            className="style-menu"
            trigger={
              <>
                <span className="style-name">{styleName}</span>
                <ChevronDown size={14} aria-hidden="true" />
              </>
            }
            items={styleItems}
          />
        </div>
        <div className="tool-group">
          {tool("Bold", Bold, () => chain().toggleBold().run(), { pressed: s.bold, shortcut: key("B") })}
          {tool("Italic", Italic, () => chain().toggleItalic().run(), { pressed: s.italic, shortcut: key("I") })}
          {tool("Underline", Underline, () => chain().toggleUnderline().run(), { pressed: s.underline, shortcut: key("U") })}
          {tool("Strikethrough", Strikethrough, () => chain().toggleStrike().run(), { pressed: s.strike, shortcut: key("S", { shift: true }) })}
          {tool("Highlight", Highlighter, () => chain().toggleHighlight().run(), { pressed: s.highlight, shortcut: key("H", { shift: true }) })}
          {tool(s.link ? "Edit link" : "Add link", Link, onLink, { pressed: s.link, shortcut: key("K") })}
        </div>
        <div className="tool-group">
          <Menu
            label="Alignment"
            trigger={
              <>
                <AlignIcon size={ICON} aria-hidden="true" />
                <ChevronDown size={12} aria-hidden="true" />
              </>
            }
            items={alignItems}
          />
          {tool("Bulleted list", List, () => chain().toggleBulletList().run(), { pressed: s.bullet, shortcut: key("8", { shift: true }) })}
          {tool("Numbered list", ListOrdered, () => chain().toggleOrderedList().run(), { pressed: s.ordered, shortcut: key("7", { shift: true }) })}
          {tool("Block quote", TextQuote, () => chain().toggleBlockquote().run(), { pressed: s.quote, shortcut: key("B", { shift: true }) })}
          <Menu
            label={s.inTable ? "Table options" : "Insert table"}
            trigger={
              <>
                <Table size={ICON} aria-hidden="true" />
                <ChevronDown size={12} aria-hidden="true" />
              </>
            }
            items={tableItems}
          />
          <Menu label="More formatting" trigger={<Ellipsis size={ICON} aria-hidden="true" />} items={moreItems} />
        </div>
        <div className="tool-group tool-group-last">
          {tool("Find and replace", Search, onFind, { shortcut: key("F") })}
          <button
            type="button"
            className={`tool${dictation.listening ? " is-live" : ""}`}
            aria-label={dictation.listening ? "Stop dictating" : "Dictate"}
            aria-pressed={dictation.listening}
            disabled={!dictation.supported}
            title={dictation.supported ? (dictation.listening ? "Stop dictating" : "Dictate") : "This browser doesn't support dictation"}
            onMouseDown={(e) => e.preventDefault()}
            onClick={toggleDictation}
          >
            <Mic size={ICON} strokeWidth={2.2} aria-hidden="true" />
            {dictation.listening && <span className="live-label">Listening</span>}
          </button>
        </div>
      </div>
      <div className="dictation-status" aria-live="polite">
        {dictation.listening && <span>Listening{dictation.interim ? `: “${dictation.interim}”` : "…"}</span>}
        {dictation.error && <span className="error-text">{dictation.error}</span>}
      </div>
      <Dialog open={explainDictation} title="Before you dictate" onClose={() => setExplainDictation(false)}>
        <p>
          Dictated text is labeled <strong>Dictated</strong> in your process, never as pasted, so dictating is never treated as a problem.
        </p>
        <p>
          Breadcrumb uses your browser's speech recognition. Some browsers (Chrome, for example) send the audio to their own servers to turn
          it into text. Breadcrumb itself never sends or stores your audio. You can also use your computer's own dictation instead.
        </p>
        <div className="dialog-actions">
          <button type="button" className="button" onClick={() => setExplainDictation(false)}>
            Cancel
          </button>
          <button
            type="button"
            className="button button-primary"
            onClick={() => {
              try {
                localStorage.setItem(DICTATION_ACK, "1");
              } catch {
                /* the notice will show again next time */
              }
              setExplainDictation(false);
              editor.commands.focus();
              dictation.start();
            }}
          >
            Start dictating
          </button>
        </div>
      </Dialog>
    </>
  );
}
