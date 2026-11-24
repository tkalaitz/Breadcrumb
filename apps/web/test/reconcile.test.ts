// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import type { EditEvent } from "@breadcrumb/protocol";
import { reconcileDraft, textToDoc } from "../src/editor/extensions";

const events: EditEvent[] = [
  { v: 1, seq: 0, t: 1, pos: 0, del: 0, ins: "First line", src: "typed" },
  { v: 1, seq: 1, t: 2, pos: 10, del: 0, ins: "\n\nThird", src: "typed" },
];

describe("reconcileDraft", () => {
  it("keeps a saved document that matches its history", () => {
    const doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "First line", marks: [{ type: "bold" }] }] }, { type: "paragraph" }, { type: "paragraph", content: [{ type: "text", text: "Third" }] }] };
    expect(reconcileDraft(doc, events)).toEqual({ content: doc, restored: false });
  });

  it("rebuilds the text from history when the saved document disagrees", () => {
    const stale = { type: "doc", content: [{ type: "paragraph" }] };
    const result = reconcileDraft(stale, events);
    expect(result.restored).toBe(true);
    expect(result.content).toEqual(textToDoc("First line\n\nThird"));
  });

  it("opens a new draft empty", () => {
    expect(reconcileDraft(null, [])).toEqual({ content: null, restored: false });
  });
});
