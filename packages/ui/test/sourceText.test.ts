import { beforeAll, describe, expect, it } from "vitest";
import { analyzeBundle, type Analysis, type Span } from "@breadcrumb/analytics";
import { buildSamples } from "@breadcrumb/samples";
import { sourceParagraphs } from "../src/sourceText";

let samples: Record<string, Analysis> = {};
beforeAll(async () => {
  const built = await buildSamples();
  samples = Object.fromEntries(built.samples.map(({ script, bundle }) => [script.id, analyzeBundle(bundle)]));
});

const joined = (a: Pick<Analysis, "text" | "spans">) =>
  sourceParagraphs(a)
    .map((p) => p.runs.map((r) => r.text).join(""))
    .join("\n");

describe("the text, coloured by source", () => {
  it("keeps every non-empty line of the text, word for word", () => {
    for (const a of Object.values(samples)) {
      const lines = a.text.split("\n").filter((l) => l.trim());
      expect(joined(a)).toBe(lines.join("\n"));
    }
  });

  it("marks the pasted passage and leaves typed text plain", () => {
    const a = samples["external-paste"]!;
    const runs = sourceParagraphs(a).flatMap((p) => p.runs);
    expect(runs.some((r) => r.key === null && r.group === "typed")).toBe(true);
    expect(runs.some((r) => r.key === "paste-external" || r.key === "annotated")).toBe(true);
    // Neighbouring runs never share a source: they are joined.
    for (const p of sourceParagraphs(a)) for (let i = 1; i < p.runs.length; i++) expect(p.runs[i]!.key).not.toBe(p.runs[i - 1]!.key);
  });

  it("cuts a paste that spans two paragraphs at the line break, and names headings from the outline", () => {
    const text = "Title\nTyped. Pasted\nmore pasted. Typed.";
    const spans: Span[] = [
      { start: 0, end: 13, src: "typed", session: 0 },
      { start: 13, end: 32, src: "block", session: 0, seq: 3 },
      { start: 32, end: text.length, src: "typed", session: 0 },
    ];
    const ps = sourceParagraphs({ text, spans }, [{ at: 5, kind: "title" }]);
    expect(ps.map((p) => p.role)).toEqual(["title", "body", "body"]);
    expect(ps[1]!.runs).toEqual([
      { text: "Typed. ", key: null, group: "typed" },
      { text: "Pasted", key: "block", group: "block" },
    ]);
    expect(ps[2]!.runs).toEqual([
      { text: "more pasted.", key: "block", group: "block" },
      { text: " Typed.", key: null, group: "typed" },
    ]);
  });

  it("shows annotated text as commented, whatever its source", () => {
    const text = "Quoted words here.";
    const ps = sourceParagraphs({ text, spans: [{ start: 0, end: text.length, src: "paste-external", session: 0, ann: "a1" }] });
    expect(ps[0]!.runs).toEqual([{ text, key: "annotated", group: "annotated" }]);
  });
});
