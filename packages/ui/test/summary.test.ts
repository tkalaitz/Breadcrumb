import { beforeAll, describe, expect, it } from "vitest";
import { analyzeBundle, type Analysis, type Span } from "@breadcrumb/analytics";
import { buildSamples } from "@breadcrumb/samples";
import { formatDuration } from "../src/format";
import { describeProcess, passageLine, passageMap, passageTrait, type Formatters } from "../src/summary";

const day = (t: number) => new Date(t).toISOString().slice(0, 10);
const fmt: Formatters = { day, range: (a, b) => `${day(a)}–${day(b)}`, duration: formatDuration };

let samples: Record<string, Analysis> = {};
beforeAll(async () => {
  const built = await buildSamples();
  samples = Object.fromEntries(built.samples.map(({ script, bundle }) => [script.id, analyzeBundle(bundle)]));
});

/** A hand-made analysis: typed text, one session, for the shapes the samples don't cover. */
function typed(text: string, start = Date.UTC(2026, 10, 18, 15)): Analysis {
  const spans: Span[] = [{ start: 0, end: text.length, src: "typed", session: 0 }];
  return {
    text,
    spans,
    prompts: [],
    ledger: [],
    rhythm: { deletionRatio: 0.05 },
    pacing: { sessions: [{ index: 0, start, end: start + 600_000, elided: false, activeMs: 540_000, added: text.length, deleted: 0 }], days: [], totalActiveMs: 540_000, spanDays: 1 },
  } as unknown as Analysis;
}

describe("the summary", () => {
  it("tells a typed, revised draft as typed, with its revision", () => {
    const s = describeProcess(samples["iterative-reviser"]!, fmt);
    expect(s[0]).toMatch(/^This Doc has 193 words, written over 7 days \(.+\) in 4 separate sittings, with 12 min of writing time, not counting breaks\.$/);
    expect(s).toContain("Nearly all of the text was typed in this Doc.");
    expect(s).toContain("There was some revising: 27 characters deleted for every 100 added.");
    expect(s[s.length - 1]).toBe("Breadcrumb found no questions for the writer. Questions below lists what it checked for.");
  });

  it("names the pastes, the day they arrived, and the open question", () => {
    const s = describeProcess(samples["external-paste"]!, fmt);
    expect(s).toContain("56% of the text was pasted in from somewhere else on 2026-11-19, in 2 chunks.");
    expect(s).toContain("Those chunks have barely been changed since.");
    expect(s[s.length - 1]).toBe("Breadcrumb found one question for the writer, about paragraph 2. See Questions below.");
  });

  it("accounts for the rest of the text when little was typed, as shares of the whole", () => {
    const s = describeProcess(samples["dictation-user"]!, fmt);
    expect(s).toContain("31% of the text was typed in this Doc.");
    expect(s).toContain("51% has a comment from the writer and 18% came from dictation or a text expander.");
  });

  it("says one session plainly", () => {
    expect(describeProcess(typed("A short note, typed at once."), fmt)[0]).toBe("This Doc has 6 words, written in one sitting on 2026-11-18, with 9 min of writing time, not counting breaks.");
  });
});

describe("paragraph by paragraph", () => {
  it("lists paragraphs with their story", () => {
    const map = passageMap(samples["external-paste"]!);
    expect(map.kind).toBe("paragraphs");
    expect(map.passages.map((p) => p.number)).toEqual([1, 2, 3, 4]);
    expect(passageTrait(map.passages[0]!)).toMatchObject({ label: "Typed", group: "typed", share: 1 });
    expect(passageLine(map.passages[0]!, fmt)).toBe("1 session, 2026-11-15");
    expect(passageTrait(map.passages[1]!)).toMatchObject({ label: "Pasted", group: "paste-external" });
    expect(passageLine(map.passages[1]!, fmt)).toBe("149 words at once · 2026-11-19 · 1 question");
  });

  it("gives a block the same word count as the question about it", () => {
    const a = samples["external-paste"]!;
    const question = a.prompts.find((p) => p.rule === "large-external-paste")!;
    const words = Number(/(\d+) words/.exec(question.message)![1]);
    expect(passageMap(a).passages[1]!.block!.words).toBe(words);
  });

  it("tags a mixed passage with its main source and share, and names the next source in the line", () => {
    const p = passageMap(samples["dictation-user"]!).passages[2]!;
    const trait = passageTrait(p)!;
    expect(trait.label).toBe("Dictation");
    expect(trait.share).toBeLessThan(0.95);
    expect(passageLine(p, fmt)).toBe("20% typed · 1 session, 2026-11-18");
  });

  it("groups paragraphs into sections when the text has headings", () => {
    const text = "A Title for the Essay\nAn opening paragraph that ends here.\nThe First Part\nBody text, with a full stop.\nMore body text.\nThe Second Part\nThe end.";
    const map = passageMap(typed(text));
    expect(map.kind).toBe("sections");
    // The title stands apart; text before the first heading is the opening.
    expect(map.passages.map((p) => [p.title, p.role])).toEqual([
      ["A Title for the Essay", "title"],
      ["Opening", undefined],
      ["The First Part", undefined],
      ["The Second Part", undefined],
    ]);
    // Each section runs from its heading to the line before the next heading.
    expect(text.slice(map.passages[2]!.from, map.passages[2]!.to)).toBe("The First Part\nBody text, with a full stop.\nMore body text.");
  });

  it("gathers a table of contents into one light row, instead of a section per entry", () => {
    const text = [
      "Agentic Design Handbook",
      "1 Glossary of Agentic Design",
      "2 Structuring Your Workspace",
      "3 Choosing the Right Model",
      "4 Reviewing the Output",
      "Glossary of Agentic Design",
      "An agent is a program that acts on its own, within limits that a person sets.",
      "Structuring Your Workspace",
      "Keep each project in its own folder, with its notes beside it.",
    ].join("\n");
    const map = passageMap(typed(text));
    expect(map.kind).toBe("sections");
    expect(map.passages.map((p) => [p.title, p.role])).toEqual([
      ["Agentic Design Handbook", "title"],
      ["Contents", "contents"],
      ["Glossary of Agentic Design", undefined],
      ["Structuring Your Workspace", undefined],
    ]);
  });

  it("never takes table cells for headings, and keeps a table as one passage", () => {
    const text = "An opening paragraph, with a full stop.\nLevel\tMechanism\nMaterial\tPhysical constraint\nThe closing paragraph, with a full stop.";
    const map = passageMap(typed(text));
    expect(map.kind).toBe("paragraphs");
    expect(map.passages.map((p) => [p.title, p.role ?? null, p.number])).toEqual([
      ["An opening paragraph, with a full stop.", null, 1],
      ["Table", "table", null],
      ["The closing paragraph, with a full stop.", null, 4],
    ]);
  });

  it("marks a heading with no text under it as light", () => {
    const text = "Part One\nThe First Chapter\nBody text, with a full stop.\nThe Second Chapter\nMore body text.";
    const map = passageMap(typed(text));
    expect(map.passages.map((p) => [p.title, p.role])).toEqual([
      ["Part One", "title"],
      ["The First Chapter", undefined],
      ["The Second Chapter", undefined],
    ]);
    const parts = passageMap(typed("Essay Title\nAn opening paragraph, with a full stop.\nPart One\nThe First Chapter\nBody text.\nThe Second Chapter\nMore text."));
    expect(parts.passages.find((p) => p.title === "Part One")?.role).toBe("heading");
  });

  it("takes titles and headings from the Doc's paragraph styles when it has them", () => {
    const lines = [
      "On Bridges", // Title
      "A study of three crossings", // Subtitle
      "Jane Writer",
      "Professor Smith",
      "Introduction", // Heading 1
      "Bridges join places, and the choice of where to put one is never neutral.",
      "The Old Crossing", // Heading 2
      "Short line without punctuation",
      "It stood for two hundred years before the river moved.",
    ];
    const text = lines.join("\n");
    const end = (line: string) => text.indexOf(line) + line.length;
    const outline = [
      { at: end("On Bridges"), kind: "title" as const },
      { at: end("A study of three crossings"), kind: "subtitle" as const },
      { at: end("Introduction"), kind: "heading" as const },
      { at: end("The Old Crossing"), kind: "heading" as const },
      { at: 3, kind: "heading" as const }, // not the end of a line: ignored
    ];
    const map = passageMap(typed(text), outline);
    expect(map.kind).toBe("sections");
    // The subtitle joins the title, the name lines are the opening, and an unstyled short line is not a heading.
    expect(map.passages.map((p) => [p.title, p.role ?? null])).toEqual([
      ["On Bridges", "title"],
      ["Opening", null],
      ["Introduction", null],
      ["The Old Crossing", null],
    ]);
    expect(text.slice(map.passages[0]!.from, map.passages[0]!.to)).toBe("On Bridges\nA study of three crossings");
  });

  it("finds a table of contents by the headings its entries name", () => {
    const lines = ["Handbook", "Contents", "Glossary .... 2", "Workspace .... 5", "Glossary", "Words, defined.", "Workspace", "Folders, kept tidy."];
    const text = lines.join("\n");
    const at = (i: number) => lines.slice(0, i + 1).join("\n").length;
    const outline = [0, 1, 4, 6].map((i) => ({ at: at(i), kind: i === 0 ? ("title" as const) : ("heading" as const) }));
    const map = passageMap(typed(text), outline);
    expect(map.passages.map((p) => [p.title, p.role ?? null])).toEqual([
      ["Handbook", "title"],
      ["Contents", "contents"],
      ["Glossary", null],
      ["Workspace", null],
    ]);
  });

  it("keeps plain paragraphs when there is at most one heading", () => {
    const map = passageMap(typed("Just a Title\nOne paragraph.\nAnother paragraph."));
    expect(map.kind).toBe("paragraphs");
    expect(map.passages).toHaveLength(3);
  });
});
