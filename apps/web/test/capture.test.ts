// @vitest-environment happy-dom
import fc from "fast-check";
import { afterEach, describe, expect, it } from "vitest";
import { Editor } from "@tiptap/core";
import { replay, type EditEvent, type Source } from "@breadcrumb/protocol";
import { buildAuthorship, viewsFromEvents } from "@breadcrumb/analytics";
import { Capture, SOURCE_META, type CapturedChange } from "../src/capture/extension";
import { project } from "../src/capture/projection";
import { diffText } from "../src/capture/diff";
import { classify } from "../src/capture/classify";
import { documentExtensions } from "../src/editor/extensions";
import { FindReplace, findMatches, getFindState, replaceAll, replaceCurrent, setSearch } from "../src/editor/findReplace";

let editors: Editor[] = [];
afterEach(() => {
  editors.forEach((e) => e.destroy());
  editors = [];
});

function setup(content = "<p></p>") {
  const events: EditEvent[] = [];
  const editor = new Editor({
    element: document.createElement("div"),
    extensions: [
      ...documentExtensions(),
      FindReplace,
      Capture.configure({
        onChange: (c: CapturedChange) => events.push({ v: 1, seq: events.length, t: events.length, ...c }),
      }),
    ],
    content,
  });
  editors.push(editor);
  const text = () => project(editor.state.doc).text;
  const insertAt = (pos: number, s: string, meta?: Record<string, unknown>) => {
    editor.commands.setTextSelection(pos);
    const tr = editor.state.tr.insertText(s);
    for (const [k, v] of Object.entries(meta ?? {})) tr.setMeta(k, v);
    editor.view.dispatch(tr);
  };
  return { editor, events, text, insertAt };
}

describe("diffText", () => {
  it("uses the hint to place an insertion inside a run of equal characters", () => {
    expect(diffText("xa", "xaa", 1)).toEqual({ pos: 1, del: 0, ins: "a" });
    expect(diffText("xa", "xaa")).toEqual({ pos: 2, del: 0, ins: "a" });
  });
  it("returns null when nothing changed", () => {
    expect(diffText("same", "same")).toBeNull();
  });
  it("always produces a change that replays", () => {
    fc.assert(
      fc.property(fc.string(), fc.string(), fc.nat(), (a, b, hint) => {
        const c = diffText(a, b, hint % (a.length + 1));
        const out = c ? a.slice(0, c.pos) + c.ins + a.slice(c.pos + c.del) : a;
        expect(out).toBe(b);
      }),
    );
  });
});

describe("classify", () => {
  const cases: [Parameters<typeof classify>[0], string, Source][] = [
    [{}, "a", "typed"],
    [{}, "\n", "typed"],
    [{}, "👩‍🔬", "typed"],
    [{}, "", "delete"],
    [{ inputType: "insertText" }, "several words at once", "burst"],
    [{}, "unexplained text", "burst"],
    [{ uiEvent: "paste" }, "pasted", "paste-external"],
    [{ uiEvent: "paste", pasteOrigin: "internal" }, "moved", "paste-internal"],
    [{ uiEvent: "drop", pasteOrigin: "internal" }, "dragged", "paste-internal"],
    [{ uiEvent: "cut" }, "", "delete"],
    [{ composing: true }, "你好", "ime"],
    [{ inputType: "insertCompositionText" }, "é", "ime"],
    [{ inputType: "insertReplacementText" }, "the", "autocorrect"],
    [{ history: "undo" }, "restored", "undo"],
    [{ history: "redo" }, "", "redo"],
    [{ explicit: "dictation", uiEvent: "paste" }, "spoken words", "dictation"],
  ];
  it.each(cases)("%j + %j → %s", (ctx, ins, expected) => {
    expect(classify(ctx, ins)).toBe(expected);
  });
});

describe("capture in a live editor", () => {
  it("records typing, Enter, deletion and formatting-free changes", () => {
    const { editor, events, text, insertAt } = setup();
    insertAt(1, "H");
    insertAt(2, "i");
    editor.commands.splitBlock();
    insertAt(editor.state.selection.from, "x");
    editor.commands.setTextSelection({ from: 1, to: 2 });
    editor.commands.toggleBold(); // formatting only: no event
    editor.commands.setTextSelection({ from: 1, to: 3 });
    editor.commands.deleteSelection();
    expect(text()).toBe("\nx");
    expect(events.map((e) => [e.src, e.pos, e.del, e.ins])).toEqual([
      ["typed", 0, 0, "H"],
      ["typed", 1, 0, "i"],
      ["typed", 2, 0, "\n"],
      ["typed", 3, 0, "x"],
      ["delete", 0, 2, ""],
    ]);
    expect(replay(events)).toBe(text());
  });

  it("labels pastes, internal pastes, dictation, undo and redo", () => {
    const { editor, events, text, insertAt } = setup("<p>abc</p>");
    insertAt(4, " pasted text", { uiEvent: "paste" });
    editor.storage.breadcrumbCapture.copies.remember("abc");
    editor.storage.breadcrumbCapture.pendingPaste = { origin: "internal", at: performance.now() };
    insertAt(1, "abc", { uiEvent: "paste" });
    insertAt(1, "spoken words ", { [SOURCE_META]: "dictation" });
    editor.commands.undo();
    editor.commands.redo();
    expect(events.map((e) => e.src)).toEqual(["paste-external", "paste-internal", "dictation", "undo", "redo"]);
    expect(replay(events, "abc")).toBe(text());
  });

  it("records a typed character inside a run of identical characters at the cursor", () => {
    const { events, insertAt } = setup("<p>xa</p>");
    insertAt(2, "a"); // between x and a
    expect(events[0]).toMatchObject({ pos: 1, ins: "a" });
  });

  it("records each replacement in a replace-all separately, keeping the text between them typed", () => {
    const { editor, events, text } = setup("<p>the cat and the hat</p><p>The end</p>");
    setSearch(editor, "the", false);
    expect(getFindState(editor.state).matches).toHaveLength(3);
    expect(replaceAll(editor, "a")).toBe(3);
    expect(text()).toBe("a cat and a hat\na end");
    // One small edit per match: the text between matches is untouched, so it keeps its attribution.
    expect(events.map((e) => [e.src, e.pos, e.del, e.ins])).toEqual([
      ["replace", 20, 3, "a"],
      ["replace", 12, 3, "a"],
      ["replace", 0, 3, "a"],
    ]);
    expect(replay(events, "the cat and the hat\nThe end")).toBe(text());
  });

  it("keeps typed text attributed as typed after a replace-all", () => {
    const { editor, events, insertAt } = setup();
    insertAt(1, "a");
    insertAt(2, "b");
    insertAt(3, "a");
    setSearch(editor, "a", false);
    replaceAll(editor, "XY");
    const { spans, text } = buildAuthorship(viewsFromEvents(events));
    expect(text).toBe("XYbXY");
    expect(spans.map((s) => [text.slice(s.start, s.end), s.src])).toEqual([
      ["XY", "replace"],
      ["b", "typed"],
      ["XY", "replace"],
    ]);
  });

  it("replaces only the current match, and finds case-sensitively when asked", () => {
    const { editor, text } = setup("<p>Bread bread BREAD</p>");
    setSearch(editor, "bread", true);
    expect(getFindState(editor.state).matches).toHaveLength(1);
    replaceCurrent(editor, "toast");
    expect(text()).toBe("Bread toast BREAD");
    expect(findMatches(editor.state.doc, "BREAD", false)).toHaveLength(2);
  });

  it("records table insertion and cell edits as text changes that replay", () => {
    const { editor, events, text } = setup("<p>Before</p>");
    editor.chain().setTextSelection(7).insertTable({ rows: 2, cols: 2, withHeaderRow: true }).run();
    editor.chain().addRowAfter().run();
    editor.view.dispatch(editor.state.tr.insertText("cell"));
    expect(replay(events, "Before")).toBe(text());
    expect(text()).toContain("cell");
  });

  type Op =
    | { kind: "type" | "burst" | "paste"; pos: number; text: string }
    | { kind: "delete" | "bold" | "highlight" | "underline"; from: number; to: number }
    | { kind: "enter" | "join" | "heading" | "list" | "ordered" | "quote" | "hardBreak" | "align" | "table" | "hr" | "addRow" | "addColumn" | "deleteRow" | "deleteColumn" | "deleteTable"; pos: number }
    | { kind: "replaceAll"; text: string; with: string }
    | { kind: "undo" | "redo" };

  const frac = fc.double({ min: 0, max: 1, noNaN: true });
  const opArb: fc.Arbitrary<Op> = fc.oneof(
    { weight: 6, arbitrary: fc.record({ kind: fc.constant("type" as const), pos: frac, text: fc.string({ minLength: 1, maxLength: 1 }) }) },
    { weight: 2, arbitrary: fc.record({ kind: fc.constantFrom("burst" as const, "paste" as const), pos: frac, text: fc.string({ minLength: 2, maxLength: 30 }) }) },
    { weight: 2, arbitrary: fc.record({ kind: fc.constantFrom("delete" as const, "bold" as const, "highlight" as const, "underline" as const), from: frac, to: frac }) },
    {
      weight: 4,
      arbitrary: fc.record({
        kind: fc.constantFrom(
          "enter" as const,
          "join" as const,
          "heading" as const,
          "list" as const,
          "ordered" as const,
          "quote" as const,
          "hardBreak" as const,
          "align" as const,
          "table" as const,
          "hr" as const,
          "addRow" as const,
          "addColumn" as const,
          "deleteRow" as const,
          "deleteColumn" as const,
          "deleteTable" as const,
        ),
        pos: frac,
      }),
    },
    { weight: 1, arbitrary: fc.record({ kind: fc.constant("replaceAll" as const), text: fc.constantFrom("e", "re", "a", " "), with: fc.constantFrom("", "X", "long replacement") }) },
    { weight: 1, arbitrary: fc.record({ kind: fc.constantFrom("undo" as const, "redo" as const) }) },
  ) as fc.Arbitrary<Op>;

  it("replaying captured events always reproduces the editor's text", () => {
    fc.assert(
      fc.property(fc.array(opArb, { minLength: 1, maxLength: 60 }), (ops) => {
        const { editor, events, text, insertAt } = setup("<p>Start here.</p><p>Second paragraph.</p>");
        const base = text();
        const at = (f: number) => Math.max(1, Math.floor(f * editor.state.doc.content.size));
        for (const op of ops) {
          const c = editor.chain();
          switch (op.kind) {
            case "type":
            case "burst":
              insertAt(at(op.pos), op.text);
              break;
            case "paste":
              editor.commands.setTextSelection(at(op.pos));
              editor.chain().setMeta("uiEvent", "paste").insertContent([
                { type: "paragraph", content: [{ type: "text", text: op.text }] },
                { type: "paragraph", content: [{ type: "text", text: "more" }] },
              ]).run();
              break;
            case "delete":
            case "bold":
            case "highlight":
            case "underline": {
              const [from, to] = [at(op.from), at(op.to)].sort((a, b) => a - b);
              editor.commands.setTextSelection({ from: from!, to: to! });
              if (op.kind === "delete") editor.commands.deleteSelection();
              else if (op.kind === "bold") editor.commands.toggleBold();
              else if (op.kind === "highlight") editor.commands.toggleHighlight();
              else editor.commands.toggleUnderline();
              break;
            }
            case "ordered":
              c.setTextSelection(at(op.pos)).toggleOrderedList().run();
              break;
            case "align":
              c.setTextSelection(at(op.pos)).setTextAlign("center").run();
              break;
            case "table":
              c.setTextSelection(at(op.pos)).insertTable({ rows: 2, cols: 2, withHeaderRow: true }).run();
              break;
            case "hr":
              c.setTextSelection(at(op.pos)).setHorizontalRule().run();
              break;
            case "addRow":
              c.setTextSelection(at(op.pos)).addRowAfter().run();
              break;
            case "addColumn":
              c.setTextSelection(at(op.pos)).addColumnAfter().run();
              break;
            case "deleteRow":
              c.setTextSelection(at(op.pos)).deleteRow().run();
              break;
            case "deleteColumn":
              c.setTextSelection(at(op.pos)).deleteColumn().run();
              break;
            case "deleteTable":
              c.setTextSelection(at(op.pos)).deleteTable().run();
              break;
            case "replaceAll":
              setSearch(editor, op.text, false);
              replaceAll(editor, op.with);
              break;
            case "enter":
              c.setTextSelection(at(op.pos)).splitBlock().run();
              break;
            case "join":
              c.setTextSelection(at(op.pos)).joinBackward().run();
              break;
            case "heading":
              c.setTextSelection(at(op.pos)).toggleHeading({ level: 2 }).run();
              break;
            case "list":
              c.setTextSelection(at(op.pos)).toggleBulletList().run();
              break;
            case "quote":
              c.setTextSelection(at(op.pos)).toggleBlockquote().run();
              break;
            case "hardBreak":
              c.setTextSelection(at(op.pos)).setHardBreak().run();
              break;
            case "undo":
              editor.commands.undo();
              break;
            case "redo":
              editor.commands.redo();
              break;
          }
          expect(replay(events, base)).toBe(text());
        }
      }),
      { numRuns: 150 },
    );
  });
});
